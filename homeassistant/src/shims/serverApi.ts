// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Ersatz für src/state/serverApi.ts der App: gleiche call()-Schnittstelle, Server-Adresse aus den Add-on-Optionen.
export type Result<T> = {ok: true; data: T} | {ok: false; error: string; status?: number; detail?: string};

export let SERVER_URL = 'https://thalixcrypt.de';
export const setServer = (url: string) => {
  SERVER_URL = url.replace(/\/+$/, '');
};

export async function call<T>(p: string, init: RequestInit = {}, token?: string, timeoutMs = 15000): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(SERVER_URL + p, {
      ...init,
      signal: controller.signal,
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {}), ...((init.headers as object) || {})},
    });
    const body = (await res.json().catch(() => ({}))) as {error?: string};
    if (!res.ok) {
      return {ok: false, error: body.error || 'server_error', status: res.status};
    }
    return {ok: true, data: body as T};
  } catch (e) {
    return {ok: false, error: 'offline', detail: String((e as Error)?.message || e).slice(0, 120)};
  } finally {
    clearTimeout(timer);
  }
}
export const abortLongPolls = () => {};
