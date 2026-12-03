// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// thalixcrypt-Bot (bot.js, derselbe wie im Home-Assistant-Add-on und im Hermes-Plugin) als Kindprozess.
// Die Verschlüsselung (MLS mit X-Wing) steckt im Bot; dieses Plugin spricht nur über 127.0.0.1 mit ihm:
//   GET /events?after=<n>&wait=<s>   eingegangene Nachrichten      POST /send {to, text}   GET /status
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type ThalixcryptAccount = {
  accountId: string;
  enabled: boolean;
  configured: boolean;
  botName: string;
  allowFrom: string[];
  defaultTo?: string;
  greeting?: string;
  apiPort: number;
  server?: string;
  node?: string;
};

export type BotEvent = { seq: number; id: string; from: string; text: string; ts: number };

// .cjs: das Paket ist "type": "module", der gebaute Bot ist CommonJS
const BOT_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bot.cjs");

export function dataDir(): string {
  const state =
    process.env.OPENCLAW_STATE_DIR || path.join(process.env.OPENCLAW_HOME || os.homedir(), ".openclaw");
  return path.join(state, "thalixcrypt");
}

const apiToken = () => {
  try {
    return fs.readFileSync(path.join(dataDir(), "api-token"), "utf8").trim();
  } catch {
    return "";
  }
};

export async function botRequest<T>(
  account: Pick<ThalixcryptAccount, "apiPort">,
  pathname: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<{ status: number; data: T }> {
  const timeout = AbortSignal.timeout(init.timeoutMs ?? 30_000);
  const res = await fetch(`http://127.0.0.1:${account.apiPort}${pathname}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${apiToken()}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

const SEND_ERRORS: Record<string, string> = {
  not_contact: "has not accepted the bot's contact request yet",
  not_allowed: "is not in channels.thalixcrypt.allowFrom",
};

export async function sendBotText(account: ThalixcryptAccount, to: string, text: string) {
  const target = to.replace(/^thalixcrypt:/i, "").replace(/^@/, "").trim().toLowerCase();
  const r = await botRequest<{ ok?: boolean; id?: string; error?: string }>(account, "/send", {
    method: "POST",
    body: { to: target, text },
    timeoutMs: 60_000,
  });
  if (r.status !== 200 || !r.data.ok || !r.data.id) {
    const why = SEND_ERRORS[r.data.error ?? ""];
    throw new Error(`thalixcrypt: ${why ? `${target} ${why}` : `send failed (HTTP ${r.status} ${r.data.error ?? ""})`}`);
  }
  return { to: target, messageId: r.data.id };
}

/** Startet bot.js und wartet, bis seine Schnittstelle antwortet. */
export async function startBot(account: ThalixcryptAccount, log?: (m: string) => void): Promise<ChildProcess> {
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const options: Record<string, unknown> = {
    name: account.botName,
    allowed_users: account.allowFrom,
    greeting: true,
    ...(account.greeting ? { greeting_text: account.greeting } : {}),
    ...(account.server ? { server: account.server } : {}),
  };
  fs.writeFileSync(path.join(dir, "options.json"), JSON.stringify(options, null, 1), { mode: 0o600 });
  const logFd = fs.openSync(path.join(dir, "bot.log"), "a", 0o600);
  const env: NodeJS.ProcessEnv = { ...process.env, THX_DATA: dir, THX_API_PORT: String(account.apiPort) };
  delete env.SUPERVISOR_TOKEN;
  delete env.THX_HA_URL;
  const child = spawn(account.node || process.execPath, [BOT_JS], { env, stdio: ["ignore", logFd, logFd] });
  fs.closeSync(logFd);
  log?.(`thalixcrypt bot started (pid ${child.pid}), log: ${path.join(dir, "bot.log")}`);
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    if (child.exitCode !== null) {
      throw new Error(`thalixcrypt bot exited (${child.exitCode}) – see ${path.join(dir, "bot.log")}`);
    }
    if (apiToken()) {
      try {
        if ((await botRequest(account, "/status", { timeoutMs: 3_000 })).status === 200) {
          return child;
        }
      } catch {
        // noch nicht bereit
      }
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  child.kill();
  throw new Error(`thalixcrypt bot did not start – see ${path.join(dir, "bot.log")}`);
}
