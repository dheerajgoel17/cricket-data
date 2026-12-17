/* eslint-disable @typescript-eslint/no-explicit-any */
// The last good /api/live body and the ETag the server gave it. Memory only: a reload or a new app start (a deployment) asks for a full
// snapshot again, so nothing kept from an older client build is ever validated as current. A reconnect clears it too.
let kept: { etag: string; body: any } | null = null;

export function liveRequestHeaders(): Record<string, string> {
  return { accept: "application/json", ...(kept ? { "if-none-match": kept.etag } : {}) };
}

/** The body for a 304 — only when the response names the version we sent. Null means a gap: ask for the full snapshot again. */
export function liveNotModified(etag: string | null): any | null {
  if (!kept || (etag && etag !== kept.etag)) return null;
  return kept.body;
}

export function rememberLive(body: any, etag: string | null): any {
  kept = etag ? { etag, body } : null;
  return body;
}

/** Forget the validator so the next ask is a full snapshot (reconnect, error, deploy). */
export function forgetLive(): void {
  kept = null;
}

if (typeof window !== "undefined") window.addEventListener("online", forgetLive);
