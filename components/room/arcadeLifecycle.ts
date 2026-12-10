// Lifecycle is opt-in and separate from the existing one-way input telemetry.
export const lifecycleChannel = "dotan-arcade-lifecycle";
export const lifecycleVersion = 1;

// Only audited canonical game URLs may retain an iframe off-screen. A capability reply
// is not enough: the child must stop game work, audio and document navigation before
// acknowledging suspension. Add each entry only with its reviewed game-side contract.
const auditedGameUrls: ReadonlySet<string> = new Set<string>([]);

export function supportsOffscreenLifecycle(frameUrl: string) {
  return auditedGameUrls.has(new URL(frameUrl).href);
}

export type LifecycleResponse =
  | { type: "ready" }
  | { type: "ack"; revision: number; paused: boolean; muted: boolean };

export function lifecycleResponse(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
  target: Window,
  origin: string,
  nonce: string,
): LifecycleResponse | null {
  if (event.source !== target || event.origin !== origin) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || data.channel !== lifecycleChannel ||
      data.version !== lifecycleVersion || data.nonce !== nonce) return null;
  if (data.type === "ready" && data.pause === true && data.mute === true) return { type: "ready" };
  if (data.type !== "ack" || !Number.isSafeInteger(data.revision) || data.revision <= 0 ||
      typeof data.paused !== "boolean" || typeof data.muted !== "boolean") return null;
  return { type: "ack", revision: data.revision, paused: data.paused, muted: data.muted };
}

export function lifecycleMessage(nonce: string, command: { type: "probe" } |
  { type: "set"; revision: number; paused: boolean; muted: boolean }) {
  return { channel: lifecycleChannel, version: lifecycleVersion, nonce, ...command };
}

// One session per iframe navigation. A lost or mismatched ack is a failure, never a signal to keep playing hidden.
export function createArcadeLifecycle(target: Window, origin: string, nonce: string, timeoutMs = 250) {
  let ready = false;
  let disposed = false;
  let revision = 0;
  let pending: {
    revision: number; suspended: boolean;
    timer: ReturnType<typeof setTimeout>; settle: (ok: boolean) => void;
  } | null = null;

  function finish(ok: boolean) {
    const live = pending;
    if (!live) return;
    pending = null;
    clearTimeout(live.timer);
    live.settle(ok);
  }

  function receive(event: Pick<MessageEvent, "source" | "origin" | "data">) {
    if (disposed) return;
    const response = lifecycleResponse(event, target, origin, nonce);
    if (response?.type === "ready") ready = true;
    if (response?.type === "ack" && pending?.revision === response.revision) {
      finish(response.paused === pending.suspended && response.muted === pending.suspended);
    }
  }

  function probe() {
    if (disposed) return;
    try { target.postMessage(lifecycleMessage(nonce, { type: "probe" }), origin); }
    catch { ready = false; }
  }

  function setSuspended(suspended: boolean): Promise<boolean> {
    finish(false);
    if (!ready || disposed) return Promise.resolve(false);
    const sequence = ++revision;
    return new Promise((settle) => {
      pending = { revision: sequence, suspended, settle, timer: setTimeout(() => finish(false), timeoutMs) };
      try { target.postMessage(lifecycleMessage(nonce, { type: "set", revision: sequence, paused: suspended, muted: suspended }), origin); }
      catch { finish(false); }
    });
  }

  return { receive, probe, setSuspended, canSuspend: () => ready && !disposed, dispose: () => { disposed = true; finish(false); } };
}
