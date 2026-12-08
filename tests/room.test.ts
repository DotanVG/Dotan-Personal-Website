import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOV, STATIONS, SURFACES, TOP_PX, cycleStation, dockPx, fitDistance, poseFor } from "@/components/room/stations";
import { frameUrl, roomFrameOrigins } from "@/content/room-embed";
import { deskProjects, games } from "@/components/room/games";
import { selectedProjects } from "@/content/selected-projects";

test("arrow keys cycle the stations in order and wrap; the overview enters at either end", () => {
  assert.deepEqual(STATIONS, ["arcade", "computer", "whiteboard"]);
  assert.equal(cycleStation(null, 1), "arcade");
  assert.equal(cycleStation(null, -1), "whiteboard");
  assert.equal(cycleStation("arcade", 1), "computer");
  assert.equal(cycleStation("whiteboard", 1), "arcade");
  assert.equal(cycleStation("arcade", -1), "whiteboard");
});

test("fitDistance leaves the whole rectangle in view", () => {
  const t = Math.tan((FOV * Math.PI) / 360);
  for (const [w, h, aspect] of [[2, 1, 1.6], [1, 2, 1.6], [3, 1, 0.5]]) {
    const d = fitDistance(w, h, FOV, aspect, 1);
    assert.ok(2 * d * t >= h - 1e-9 && 2 * d * t * aspect >= w - 1e-9);
    assert.ok(Math.abs(2 * d * t - h) < 1e-9 || Math.abs(2 * d * t * aspect - w) < 1e-9, "and no farther than needed");
  }
});

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

for (const [width, height] of [[1280, 800], [844, 390], [390, 844]]) {
  test(`every station frames head-on, inside the dock-free area at ${width}x${height}`, () => {
    for (const id of STATIONS) {
      const s = SURFACES[id];
      const { position, target } = poseFor(id, width, height);
      const v = [0, 1, 2].map((i) => position[i] - target[i]);
      const d = Math.hypot(v[0], v[1], v[2]);
      assert.ok(Math.abs(dot(v, s.normal) - d) < 1e-6, `${id}: camera sits on the surface normal`);
      // Head-on projection of the surface edges (NDC), then to CSS pixels.
      const t = Math.tan((FOV * Math.PI) / 360);
      const shift = dot([0, 1, 2].map((i) => s.center[i] - target[i]), s.up);
      const topPx = ((1 - (shift + s.h / 2) / (d * t)) / 2) * height;
      const bottomPx = ((1 - (shift - s.h / 2) / (d * t)) / 2) * height;
      assert.ok(topPx >= TOP_PX - 0.5, `${id}: top edge below the top inset (${topPx})`);
      assert.ok(bottomPx <= height - dockPx(height) + 0.5, `${id}: bottom edge above the dock (${bottomPx})`);
      assert.ok(s.w / 2 / (d * t * (width / height)) <= 1, `${id}: fits horizontally`);
    }
  });
}

test("the arcade holds every game; the desk holds the other selected projects", () => {
  const titles = games.map((g) => g.title);
  assert.deepEqual(titles, ["Count Dawn", "BeatEmPie", "Orbital Breach", "Dotkemon"]);
  for (const g of games) assert.equal(new URL(g.url).protocol, "https:");
  assert.deepEqual(
    [...games.map((g) => g.url).filter((u) => selectedProjects.some((p) => p.url === u)), ...deskProjects.map((p) => p.url)].sort(),
    selectedProjects.map((p) => p.url).sort(),
  );
});

test("CSP frame-src allows exactly the room's project origins", () => {
  const config = readFileSync("next.config.ts", "utf8");
  assert.match(config, /"frame-src " \+ roomFrameOrigins/);
  const frameSrc = roomFrameOrigins();
  assert.deepEqual(frameSrc?.sort(), [...games, ...deskProjects].map((p) => new URL(p.url).origin).sort());
  assert.match(config, /"frame-ancestors 'none'"/, "the site itself still refuses to be framed");
});

test("only Preview builds can select an exact game deployment URL", () => {
  const name = "NEXT_PUBLIC_ROOM_COUNT_DAWN";
  const env = "NEXT_PUBLIC_VERCEL_ENV";
  const before = [process.env[name], process.env[env]];
  const publicUrl = "https://count-dawn.vercel.app/";
  try {
    process.env[env] = "preview";
    const preview = "https://count-dawn-ab12-dotanvgs-projects.vercel.app/";
    process.env[name] = preview;
    assert.equal(frameUrl(publicUrl), preview);
    assert.ok(roomFrameOrigins().includes(new URL(preview).origin));
    process.env[name] = "https://unrelated.vercel.app/";
    assert.throws(() => frameUrl(publicUrl), /Invalid room preview origin/);
    process.env[env] = "production";
    assert.equal(frameUrl(publicUrl), publicUrl);
  } finally {
    for (const [i, key] of [name, env].entries()) {
      const value = before[i];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
