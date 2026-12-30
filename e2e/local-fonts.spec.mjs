import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, BASE } from "./lib.mjs";
import { openRoom } from "./room-interaction-helpers.mjs";

test("Clean and the Man Cave load local font faces, including both whiteboard weights", { timeout: 90000 }, async (t) => {
  const { page, close } = await launch({ signal: t.signal, width: 1280, height: 800, reducedMotion: "reduce" });
  const origin = new URL(BASE).origin;
  const fonts = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font" || /fonts\.(googleapis|gstatic)\.com/.test(request.url())) fonts.push(request.url());
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  try {
    await page.goto(BASE);
    assert.equal(await page.locator('link[rel="preload"][as="font"]').count(), 0);
    const verifyFaces = (faces) => page.evaluate(async (faces) => {
      return Promise.all(faces.map(async (face) =>
        (await document.fonts.load(face, "Career timeline")).some((f) => f.status === "loaded")
      ));
    }, faces);
    assert.deepEqual(await verifyFaces(["400 16px Inter", '600 16px "Inter Tight"', '400 16px "JetBrains Mono"']), [true, true, true]);
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    await page.getByLabel("Career timeline", { exact: true }).waitFor({ state: "visible" });
    assert.deepEqual(await verifyFaces(["500 16px Caveat", "700 16px Caveat"]), [true, true]);
    assert.equal(new Set(fonts).size >= 4, true);
    for (const url of fonts) {
      assert.equal(new URL(url).origin, origin, url);
      assert.match(new URL(url).pathname, /\/fonts\/[^/]+\.woff2$/);
    }
  } finally {
    await close();
  }
});
