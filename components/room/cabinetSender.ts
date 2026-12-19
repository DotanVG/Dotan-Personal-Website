import { IDLE, type ArcadeInput } from "./arcadeInput";

/** Send snapshots only after the loaded game's exact window and origin opt in. */
export function createCabinetSender(target: Window, origin: string, nonce: string, onReady: () => void) {
  let ready = false;
  let closed = false;
  let sequence = 0;
  let state = IDLE;
  let attempts = 0;
  let intervals = 0;
  const timer = setInterval(() => {
    if (!ready && attempts++ < 60) probe();
    else if (!ready) clearInterval(timer);
    else {
      if (++intervals % 8 === 0) probe(); // scenes may restart without iframe navigation
      if (state.x || state.y || state.buttons) send();
    }
  }, 125);
  function probe() {
    target.postMessage({ type: "dv-arcade", v: 1, kind: "input-probe", nonce }, origin);
  }
  function send() {
    target.postMessage({ type: "dv-arcade", v: 1, kind: "input-state", nonce, sequence: ++sequence, ...state }, origin);
  }
  function receive(event: Pick<MessageEvent, "source" | "origin" | "data">) {
    if (closed || ready || event.source !== target || event.origin !== origin) return;
    const d = event.data;
    if (!d || d.type !== "dv-arcade" || d.v !== 1 || d.kind !== "input-ready" || d.nonce !== nonce) return;
    ready = true;
    send();
    onReady();
  }
  probe();
  return {
    receive,
    isHeld: () => Boolean(state.x || state.y || state.buttons),
    update(next: ArcadeInput) {
      if (!ready || closed || (next.x === state.x && next.y === state.y && next.buttons === state.buttons)) return;
      state = next;
      send();
    },
    dispose() {
      if (closed) return;
      if (ready) { state = IDLE; send(); }
      closed = true;
      clearInterval(timer);
    },
  };
}
