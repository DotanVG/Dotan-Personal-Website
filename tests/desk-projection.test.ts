import { test } from "node:test";
import assert from "node:assert/strict";
import { insetAffinePanel } from "@/components/room/deskProjection";

test("affine desk fallback keeps all corners inside the bezel when panning either way", () => {
  const cases = [
    [[193.5, 281], [270.1, 281], [268.9, 415.4], [193.6, 415.4]],
    [[162, 266], [245, 290], [231, 455], [148, 418]],
    [[270, 278], [350, 268], [361, 432], [281, 453]],
  ] as const;
  const w = 350, h = 620;
  for (const bezel of cases) {
    const [a, b, c, d, e, f] = insetAffinePanel(bezel, w, h).slice(7, -1).split(",").map(Number);
    for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      const px = a * x + c * y + e, py = b * x + d * y + f;
      for (let i = 0; i < 4; i++) {
        const [x1, y1] = bezel[i], [x2, y2] = bezel[(i + 1) % 4];
        const signedDistance = ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) / Math.hypot(x2 - x1, y2 - y1);
        assert.ok(signedDistance >= .449, "the overlay leaves a slight inset inside every edge");
      }
    }
    assert.ok((a * d - b * c) * w * h > 7000, "the fitted monitor does not collapse");
  }
});
