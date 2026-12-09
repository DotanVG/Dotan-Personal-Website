import { test } from "node:test";
import assert from "node:assert/strict";
import { QUALITY_WARMUP_S, createQualityGovernor } from "@/components/room/quality";

const run = (g: ReturnType<typeof createQualityGovernor>, fps: number, seconds: number) => {
  const changes: string[] = [];
  for (let i = 0; i < fps * seconds; i++) {
    const q = g.frame(1 / fps);
    if (q) changes.push(q);
  }
  return changes;
};

test("fast frames never change the tier", () => {
  const g = createQualityGovernor("high");
  assert.deepEqual(run(g, 120, 120), []);
  assert.equal(g.quality, "high");
});

test("a start-up hitch inside the warm-up is ignored", () => {
  const g = createQualityGovernor("high");
  run(g, 10, QUALITY_WARMUP_S - 1);
  assert.deepEqual(run(g, 60, 30), []);
  assert.equal(g.quality, "high");
});

test("sustained slowness steps down one tier at a time, and never back up", () => {
  const g = createQualityGovernor("high");
  run(g, 60, 6);
  assert.deepEqual(run(g, 30, 8), ["low"], "30 fps is too slow for high");
  assert.deepEqual(run(g, 120, 60), [], "no climbing back up");
  assert.deepEqual(run(g, 20, 14), ["minimal"]);
  assert.deepEqual(run(g, 5, 30), [], "minimal is the floor");
});

test("a single slow window is not enough", () => {
  const g = createQualityGovernor("high");
  run(g, 60, 6);
  for (let i = 0; i < 10; i++) {
    assert.deepEqual(run(g, 20, 3), []);
    assert.deepEqual(run(g, 60, 3), []);
  }
  assert.equal(g.quality, "high");
});

test("software WebGL renderers are recognised so the room starts at its lightest tier", async () => {
  const { classifyRenderer } = await import("@/components/room/quality");
  for (const r of ["Google SwiftShader", "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "Microsoft Basic Render Driver"])
    assert.equal(classifyRenderer(r), "software", r);
  for (const r of ["ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)", "Apple GPU", "Adreno (TM) 640", "Mali-G78"])
    assert.equal(classifyRenderer(r), "gpu", r);
});
