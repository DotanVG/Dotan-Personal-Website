import { test } from "node:test";
import assert from "node:assert/strict";
import { createCabinetSender } from "@/components/room/cabinetSender";

test("cabinet sends only to the exact ready iframe and releases its held state on disposal", () => {
  const origin = "https://count-dawn.vercel.app";
  const sent: Array<{ data: Record<string, unknown>; origin: string }> = [];
  const target = { postMessage: (data: Record<string, unknown>, origin: string) => sent.push({ data, origin }) } as unknown as Window;
  let ready = 0;
  const nonce = "12345678-1234-1234-1234-123456789abc";
  const session = createCabinetSender(target, origin, nonce, () => ready++);
  try {
    const ack = { type: "dv-arcade", v: 1, kind: "input-ready", nonce };
    session.receive({ source: target, origin: "https://other.test", data: ack });
    session.receive({ source: null, origin, data: ack });
    session.receive({ source: target, origin, data: { ...ack, nonce: "other" } });
    session.update({ x: 1, y: 0, buttons: 1 });
    assert.equal(ready, 0);
    assert.equal(sent.length, 1);
    session.receive({ source: target, origin, data: ack });
    assert.equal(ready, 1);
    session.update({ x: .8, y: 0, buttons: 1 });
    assert.equal(session.isHeld(), true);
  } finally { session.dispose(); }
  assert.deepEqual(sent.map(({ data }) => [data.kind, data.sequence, data.x, data.buttons]), [
    ["input-probe", undefined, undefined, undefined], ["input-state", 1, 0, 0],
    ["input-state", 2, .8, 1], ["input-state", 3, 0, 0],
  ]);
  assert.ok(sent.every((entry) => entry.origin === origin));
});
