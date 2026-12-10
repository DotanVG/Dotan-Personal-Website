import { test } from "node:test";
import assert from "node:assert/strict";
import { createArcadeLifecycle, lifecycleMessage, lifecycleResponse } from "../components/room/arcadeLifecycle";

test("arcade acknowledges lifecycle only from the intended frame, origin and handshake", () => {
  const target = {} as Window;
  const origin = "https://example.test";
  const token = "session";
  const ready = { ...lifecycleMessage(token, { type: "probe" }), type: "ready", pause: true, mute: true };
  const event = { source: target, origin, data: ready };
  assert.deepEqual(lifecycleResponse(event, target, origin, token), { type: "ready" });
  assert.equal(lifecycleResponse({ ...event, source: {} as Window }, target, origin, token), null);
  assert.equal(lifecycleResponse(event, target, "https://other.test", token), null);
  assert.equal(lifecycleResponse(event, target, origin, "old"), null);
  assert.equal(lifecycleResponse({ ...event, data: { ...ready, mute: false } }, target, origin, token), null);
});

test("only well-formed acknowledgements are accepted for comparison with the pending command", () => {
  const target = {} as Window;
  const origin = "https://example.test";
  const token = "session";
  const command = lifecycleMessage(token, { type: "set", revision: 3, paused: true, muted: true });
  const ack = { ...command, type: "ack" };
  const event = { source: target, origin, data: ack };
  assert.deepEqual(lifecycleResponse(event, target, origin, token), { type: "ack", revision: 3, paused: true, muted: true });
  assert.equal(lifecycleResponse({ ...event, data: { ...ack, revision: -1 } }, target, origin, token), null);
  assert.equal(lifecycleResponse({ ...event, data: { ...ack, paused: "yes" } }, target, origin, token), null);
});

test("an opted-in session only succeeds after the current matching pause/mute or resume", async () => {
  const sent: Array<{ data: ReturnType<typeof lifecycleMessage>; to: string }> = [];
  const target = { postMessage: (data: ReturnType<typeof lifecycleMessage>, to: string) => sent.push({ data, to }) } as unknown as Window;
  const origin = "https://example.test";
  const token = "session";
  const session = createArcadeLifecycle(target, origin, token, 20);
  session.probe();
  assert.equal(sent[0].to, origin);
  assert.equal(sent[0].data.type, "probe");
  assert.equal(await session.setSuspended(true), false);
  session.receive({ source: target, origin, data: { ...sent[0].data, type: "ready", pause: true, mute: true } });
  assert.equal(session.canSuspend(), true);
  const pause = session.setSuspended(true);
  const command = sent[1].data;
  assert.equal(command.type, "set");
  session.receive({ source: target, origin, data: { ...command, type: "ack" } });
  assert.equal(await pause, true);
  const resume = session.setSuspended(false);
  // A delayed acknowledgement cannot activate a different request.
  session.receive({ source: target, origin, data: { ...command, type: "ack" } });
  assert.equal(await resume, false);
  const pending = session.setSuspended(true);
  session.dispose();
  assert.equal(await pending, false);
  assert.equal(session.canSuspend(), false);
});
