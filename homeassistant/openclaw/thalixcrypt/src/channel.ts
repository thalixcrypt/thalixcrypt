// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// thalixcrypt als OpenClaw-Kanal (User 25.10.2026: „OpenClaw / Hermes Agent Steuerung“).
// Aufbau nach dem Vorbild des eingebauten QA-Kanals: gateway.startAccount startet bot.js und holt Nachrichten,
// jede erlaubte Nachricht geht über runtime.channel.inbound an den Agenten, die Antwort zurück über bot.js.
import type { ChannelGatewayContext } from "openclaw/plugin-sdk/channel-contract";
import {
  createChatChannelPlugin,
  type OpenClawConfig,
  type PluginRuntime,
} from "openclaw/plugin-sdk/channel-core";
import { channelReadyPatch, channelStoppedPatch } from "openclaw/plugin-sdk/gateway-runtime";
import { resolveAgentRoute } from "openclaw/plugin-sdk/routing";
import { botRequest, sendBotText, startBot, type BotEvent, type ThalixcryptAccount } from "./bot.js";

export const CHANNEL_ID = "thalixcrypt" as const;
const DEFAULT_PORT = 8793;
const POLL_WAIT_SECONDS = 25;

type Section = {
  enabled?: boolean;
  botName?: string;
  allowFrom?: string[];
  defaultTo?: string;
  greeting?: string;
  apiPort?: number;
  server?: string;
  node?: string;
};

const section = (cfg: OpenClawConfig): Section =>
  ((cfg.channels as Record<string, unknown> | undefined)?.[CHANNEL_ID] as Section | undefined) ?? {};
const lc = (s: string) => s.trim().replace(/^@/, "").toLowerCase();

export function resolveAccount(cfg: OpenClawConfig, accountId?: string | null): ThalixcryptAccount {
  const s = section(cfg);
  const botName = (s.botName ?? "").trim();
  const allowFrom = (s.allowFrom ?? []).map(lc).filter(Boolean);
  return {
    accountId: accountId ?? "default",
    enabled: s.enabled !== false,
    configured: /^[A-Za-z0-9_.]{3,20}$/.test(botName) && allowFrom.length > 0,
    botName,
    allowFrom,
    defaultTo: s.defaultTo ? lc(s.defaultTo) : allowFrom[0],
    greeting: s.greeting,
    apiPort: s.apiPort ?? DEFAULT_PORT,
    server: s.server,
    node: s.node,
  };
}

async function handleInbound(ctx: ChannelGatewayContext<ThalixcryptAccount>, ev: BotEvent) {
  const rt = ctx.channelRuntime as PluginRuntime["channel"] | undefined;
  if (!rt) {
    throw new Error("thalixcrypt needs OpenClaw channel runtime support – please update OpenClaw.");
  }
  const peer = lc(ev.from);
  const text = ev.text;
  const route = resolveAgentRoute({
    cfg: ctx.cfg,
    channel: CHANNEL_ID,
    accountId: ctx.accountId,
    peer: { kind: "direct", id: peer },
  });
  const access = await rt.inbound.ingress.resolveStable({
    cfg: ctx.cfg,
    channelId: CHANNEL_ID,
    accountId: ctx.accountId,
    identity: { key: "sender", entryIdPrefix: "thalixcrypt-entry" },
    subject: { stableId: peer },
    conversation: { kind: "direct", id: peer },
    contextBinding: {
      agentId: route.agentId,
      sessionKey: route.sessionKey,
      nativeChannelId: peer,
      messageId: ev.id,
      inboundEventKind: "user_request",
    },
    dmPolicy: "allowlist",
    groupPolicy: "disabled",
    policy: {},
    allowFrom: ctx.account.allowFrom,
  });
  if (access.ingress.admission !== "dispatch") {
    ctx.log?.info?.(`thalixcrypt: message from ${peer} not admitted (${access.ingress.admission})`);
    return;
  }
  const ctxPayload = rt.inbound.buildContext({
    channel: CHANNEL_ID,
    accountId: route.accountId ?? ctx.accountId,
    messageId: ev.id,
    messageIdFull: ev.id,
    timestamp: ev.ts,
    from: peer,
    sender: { id: peer, name: peer },
    conversation: { kind: "direct", id: peer, label: peer, nativeChannelId: peer },
    route: {
      agentId: route.agentId,
      dmScope: route.dmScope,
      accountId: route.accountId,
      routeSessionKey: route.sessionKey,
      dispatchSessionKey: route.sessionKey,
    },
    reply: { to: peer, originatingTo: peer },
    message: { body: text, bodyForAgent: text, rawBody: text, commandBody: text },
    channelIngress: access,
    access: {
      commands: { authorized: true },
      mentions: { canDetectMention: false, wasMentioned: false },
    },
  });
  await rt.inbound.dispatch({
    cfg: ctx.cfg,
    channel: CHANNEL_ID,
    accountId: ctx.accountId,
    route: { agentId: route.agentId, dmScope: route.dmScope, sessionKey: route.sessionKey },
    ctxPayload,
    delivery: {
      deliver: async (payload) => {
        const reply = payload.text ?? "";
        if (!reply.trim()) {
          return;
        }
        await sendBotText(ctx.account, peer, reply);
      },
      onError: (error) => ctx.log?.warn?.(`thalixcrypt reply failed: ${String(error)}`),
    },
    record: {
      onRecordError: (error) => ctx.log?.warn?.(`thalixcrypt session record failed: ${String(error)}`),
    },
  });
}

async function startAccount(ctx: ChannelGatewayContext<ThalixcryptAccount>) {
  const account = ctx.account;
  if (!account.configured) {
    throw new Error("thalixcrypt: set channels.thalixcrypt.botName and channels.thalixcrypt.allowFrom");
  }
  ctx.setStatus({ accountId: ctx.accountId, running: true, lifecycle: "starting", configured: true, enabled: account.enabled });
  let bot = await startBot(account, (m) => ctx.log?.info?.(m));
  ctx.setStatus(channelReadyPatch({ accountId: ctx.accountId }));
  let after = 0;
  let queue = Promise.resolve();
  try {
    while (!ctx.abortSignal.aborted) {
      if (bot.exitCode !== null) {
        ctx.log?.warn?.(`thalixcrypt bot exited (${bot.exitCode}) – restarting`);
        await new Promise((r) => setTimeout(r, 5_000));
        bot = await startBot(account, (m) => ctx.log?.info?.(m));
        after = 0;
      }
      try {
        const r = await botRequest<{ events?: BotEvent[]; last?: number }>(
          account,
          `/events?after=${after}&wait=${POLL_WAIT_SECONDS}`,
          { signal: ctx.abortSignal, timeoutMs: (POLL_WAIT_SECONDS + 15) * 1000 },
        );
        if ((r.data.last ?? 0) < after) {
          after = 0; // Bot neu gestartet, Zählung beginnt von vorn
          continue;
        }
        for (const ev of r.data.events ?? []) {
          after = Math.max(after, ev.seq);
          ctx.setStatus({ accountId: ctx.accountId, lastInboundAt: Date.now() });
          queue = queue.then(() =>
            handleInbound(ctx, ev).catch((e) => ctx.log?.warn?.(`thalixcrypt inbound failed: ${String(e)}`)),
          );
        }
      } catch (e) {
        if (ctx.abortSignal.aborted) {
          break;
        }
        ctx.log?.debug?.(`thalixcrypt poll: ${String(e)}`);
        await new Promise((r) => setTimeout(r, 3_000));
      }
    }
  } finally {
    await queue;
    bot.kill();
    ctx.setStatus(channelStoppedPatch({ accountId: ctx.accountId }));
  }
}

export const thalixcryptPlugin = createChatChannelPlugin<ThalixcryptAccount>({
  base: {
    id: CHANNEL_ID,
    config: {
        listAccountIds: () => ["default"],
        resolveAccount: (cfg, accountId) => resolveAccount(cfg, accountId),
        defaultAccountId: () => "default",
        isConfigured: (account) => account.configured,
        resolveAllowFrom: ({ cfg }) => resolveAccount(cfg).allowFrom,
        resolveDefaultTo: ({ cfg }) => resolveAccount(cfg).defaultTo,
        inspectAccount: (cfg) => {
          const a = resolveAccount(cfg);
          return { enabled: a.enabled, configured: a.configured };
        },
      },
      setup: {
        applyAccountConfig: ({ cfg, input }) => ({
          ...cfg,
          channels: { ...cfg.channels, [CHANNEL_ID]: { ...section(cfg), ...(input as Section) } },
        }),
      },
    meta: {
      id: CHANNEL_ID,
      label: "thalixcrypt",
      selectionLabel: "thalixcrypt (end-to-end encrypted)",
      docsPath: "https://thalixcrypt.de/openclaw",
      blurb: "End-to-end encrypted messenger without phone number.",
    },
    capabilities: { chatTypes: ["direct"] },
    reload: { configPrefixes: [`channels.${CHANNEL_ID}`] },
    messaging: {
      normalizeTarget: (raw) => lc(raw.replace(/^thalixcrypt:/i, "")),
      targetResolver: { looksLikeId: (raw) => /^@?[A-Za-z0-9_.]{3,20}$/.test(raw.trim()), hint: "<thalixcrypt username>" },
    },
    agentPrompt: {
      inboundFormattingHints: () => ({
        text_markup: "plain_text",
        rules: [
          "thalixcrypt shows plain text: no Markdown tables, headings or code fences.",
          "Use short paragraphs and simple dashes for lists.",
        ],
      }),
    },
    gateway: { startAccount },
  },
  security: {
    dm: {
      channelKey: CHANNEL_ID,
      resolvePolicy: () => "allowlist",
      resolveAllowFrom: (account) => account.allowFrom,
      defaultPolicy: "allowlist",
    },
  },
  threading: { topLevelReplyToMode: "off" },
  outbound: {
    attachedResults: {
      channel: CHANNEL_ID,
      sendText: async (params) => sendBotText(resolveAccount(params.cfg, params.accountId), params.to, params.text),
    },
    base: { deliveryMode: "direct" },
  },
});
