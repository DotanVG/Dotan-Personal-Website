import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dragPitch, dragYaw, OVERVIEW_MAX_ZOOM, overviewPitchBounds, EMBED_CHROME_PX, embedChromeRect, FOV, GAME_ASPECT, STATIONS, SURFACES, TOP_PX, cycleStation, dockPx, dockSlideCancelled, fitDistance, fitGameFrame, overviewYawLimit, pinchZoom, poseFor, computerPanelRect, surfaceFor } from "@/components/room/stations";
import { cabinetGutterLayout, dockPx as compactDock } from "../components/room/stations";
import { dotkemonStagingParent, frameUrl, roomCabinetActions, roomCabinetWireButtons, roomFrameOrigins, roomPlayerUrl } from "@/content/room-embed";
import { deskProjects, games } from "@/components/room/games";
import { selectedProjects } from "@/content/selected-projects";
import { deskRimPose } from "@/components/room/stations";

test("arrow keys cycle the stations in order and wrap; the overview enters at either end", () => {
  assert.deepEqual(STATIONS, ["arcade", "computer", "whiteboard"]);
  assert.equal(cycleStation(null, 1), "arcade");
  assert.equal(cycleStation(null, -1), "whiteboard");
  assert.equal(cycleStation("arcade", 1), "computer");
  assert.equal(cycleStation("whiteboard", 1), "arcade");
  assert.equal(cycleStation("arcade", -1), "whiteboard");
});

test("a dock slide is called off only in the top half of the screen", () => {
  assert.equal(dockSlideCancelled(800, 844), false, "on the rail");
  assert.equal(dockSlideCancelled(423, 844), false, "just below the middle");
  assert.equal(dockSlideCancelled(421, 844), true, "just above the middle");
  assert.equal(dockSlideCancelled(-20, 844), true, "past the top");
  assert.equal(dockSlideCancelled(900, 844), false, "below the screen edge");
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
      const s = surfaceFor(id, width, height);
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

test("game deployment URLs require explicit Preview opt-in and exact validated origins", () => {
  const name = "NEXT_PUBLIC_ROOM_COUNT_DAWN";
  const env = "NEXT_PUBLIC_VERCEL_ENV";
  const optIn = "NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES";
  const before = [process.env[name], process.env[env], process.env[optIn]];
  const publicUrl = "https://count-dawn.vercel.app/";
  try {
    process.env[env] = "preview";
    const preview = "https://count-dawn-ab12-dotanvgs-projects.vercel.app/";
    process.env[name] = preview;
    delete process.env[optIn];
    assert.equal(frameUrl(publicUrl), publicUrl, "a configured but protected alias does not replace the public game by default");
    assert.ok(!roomFrameOrigins().includes(new URL(preview).origin), "no additional frame origin without explicit opt-in");
    process.env[optIn] = "1";
    assert.equal(frameUrl(publicUrl), preview);
    assert.ok(roomFrameOrigins().includes(new URL(preview).origin));
    assert.equal(frameUrl(publicUrl, "production"), publicUrl, "the config's authoritative production value takes precedence");
    assert.ok(!roomFrameOrigins("production").includes(new URL(preview).origin));
    process.env[name] = "https://unrelated.vercel.app/";
    assert.throws(() => frameUrl(publicUrl), /Invalid room preview origin/);
    process.env[env] = "production";
    assert.equal(frameUrl(publicUrl), publicUrl);
  } finally {
    for (const [i, key] of [name, env, optIn].entries()) {
      const value = before[i];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

// --- Arcade controls stay in view, below the screen and its panel (brief §3) -------------
test("overview pinch is proportional, bounded, and opens extra pan only when zoomed in", () => {
  assert.equal(pinchZoom(1, 100, 130), 1.3);
  assert.equal(pinchZoom(1.3, 130, 100), 1);
  assert.equal(pinchZoom(1, 100, 2), 0.72);
  assert.equal(pinchZoom(1, 100, 300), OVERVIEW_MAX_ZOOM);
  assert.ok(OVERVIEW_MAX_ZOOM > 1.65);
  assert.equal(overviewYawLimit(844, 390), 0);
  assert.ok(overviewYawLimit(844, 390, FOV, 1.65) > 0);
});

test("portrait overview adds a modest turn to both side walls without widening desktop framing", () => {
  const zoom = 0.72;
  const limit = overviewYawLimit(390, 844, FOV, zoom);
  assert.ok(limit > 0.38 && limit < 0.40, "phone receives about five more degrees from its old 0.30 radian limit");
  assert.equal(dragYaw(0, 1000, 390, 844, FOV, zoom), limit);
  assert.equal(dragYaw(0, -1000, 390, 844, FOV, zoom), -limit);
  assert.equal(overviewYawLimit(1280, 800, FOV, zoom), 0);
  assert.equal(overviewYawLimit(844, 390, FOV, zoom), 0);
});
test("zoomed overview permits bounded vertical tilt and widest framing recenters", () => {
  for (const [w, h] of [[390, 844], [844, 390], [1280, 800], [1920, 1080]]) {
    assert.deepEqual(overviewPitchBounds(w, h, FOV, 0.72), [0, 0]);
    assert.deepEqual(overviewPitchBounds(w, h, FOV, 1), [0, 0]);
    const [min, max] = overviewPitchBounds(w, h, FOV, OVERVIEW_MAX_ZOOM);
    assert.ok(min < 0 && max > 0, "both floor and ceiling can be inspected");
    assert.ok(min >= -0.45 && max <= 0.45, "tilt stays inside its cap");
    assert.equal(dragPitch(0, -1e5, w, h, FOV, OVERVIEW_MAX_ZOOM), min);
    assert.equal(dragPitch(0, 1e5, w, h, FOV, OVERVIEW_MAX_ZOOM), max);
    assert.equal(dragPitch(max, 0, w, h, FOV, 0.72), 0);
    assert.equal(dragPitch(min, 0, w, h, FOV, 0.72), 0);
  }
});

import { ARCADE, arcadeToWorld, panelRect } from "@/components/room/stations";
import { CONTROL_PANEL, FIXTURE_DROP, FIXTURE_R, LAMPS } from "@/components/room/layout";
import { roomProjects } from "@/content/selected-projects";
import { selectedProjectImages } from "@/content/selected-project-images";
import { deskLinks } from "@/components/room/games";

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
function projector(station: Parameters<typeof poseFor>[0], width: number, height: number) {
  const { position, target } = poseFor(station, width, height);
  const f = norm(sub(target as V, position as V));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const t = Math.tan((FOV * Math.PI) / 360);
  return (p: V): [number, number] => {
    const d = sub(p, position as V);
    const z = dot(d, f);
    return [((dot(d, r) / (z * t * (width / height)) + 1) / 2) * width, ((1 - dot(d, u) / (z * t)) / 2) * height];
  };
}
/** Control panel local point -> world. */
function panelPoint([x, y, z]: V): V {
  const c = Math.cos(CONTROL_PANEL.tiltX);
  const s = Math.sin(CONTROL_PANEL.tiltX);
  const [px, py, pz] = CONTROL_PANEL.pos;
  return arcadeToWorld([x + px, y * c - z * s + py, y * s + z * c + pz]);
}

for (const [width, height] of [[1280, 800], [844, 390], [390, 844], [820, 1180], [1180, 820]]) {
  test(`arcade joystick and buttons never cover the screen and stay visible at ${width}x${height}`, () => {
    const s = SURFACES.arcade;
    const right = cross(s.up as V, s.normal as V);
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [0, 1, 2].map((k) => s.center[k] + (right[k] * a * s.w) / 2 + (s.up[k] * b * s.h) / 2) as V);
    const [sx, , sz] = CONTROL_PANEL.stick;
    const controls = [panelPoint([sx, CONTROL_PANEL.stickTop, sz]), ...CONTROL_PANEL.buttons.map((x, i) => panelPoint([x, 0.03, i % 2 ? 0.02 : -0.02]))];
    for (const station of [null, "arcade"] as const) {
      const project = projector(station, width, height);
      const scr = corners.map(project);
      const screenBottom = Math.max(...scr.map((p) => p[1]));
      for (const c of controls.map(project)) assert.ok(c[1] > screenBottom + 1, `${station ?? "overview"}: control at y=${c[1].toFixed(0)} overlaps the screen (bottom ${screenBottom.toFixed(0)})`);
      if (station !== "arcade") continue;
      const xs = scr.map((p) => p[0]);
      const panel = fitGameFrame(panelRect(Math.min(...xs), Math.min(...scr.map((p) => p[1])), Math.max(...xs), screenBottom, width, height, true), width, height);
      for (const c of controls.map(project)) {
        assert.ok(c[1] > panel.top + panel.height, "below the open game panel");
        assert.ok(c[1] < height - dockPx(height), `above the dock (${c[1].toFixed(0)})`);
        assert.ok(c[0] > 0 && c[0] < width, "on screen horizontally");
      }
      if (width === 844 && height === 390) {
        assert.ok(panel.width >= 400 && panel.height >= 200, `game frame ${panel.width.toFixed(0)}x${panel.height.toFixed(0)}`);
        assert.ok(Math.abs(panel.width / panel.height - GAME_ASPECT) < 1e-6, "16:9, uncropped");
      }
    }
    assert.ok(ARCADE.rotY > 0);
  });
}

const LAMP_VIEWPORTS: [number, number][] = [
  [1280, 800],
  [844, 390],
  [1180, 820],
  [820, 1180],
  [390, 844],
  [375, 667],
  [430, 932],
  [360, 780],
];
for (const [width, height] of LAMP_VIEWPORTS) {
  test(`pendants preserve their world order and fit vertically in the overview at ${width}x${height}`, () => {
    const overview = projector(null, width, height);
    const samples: V[] = [
      [FIXTURE_R, 0, 0], [-FIXTURE_R, 0, 0], [0, 0, FIXTURE_R], [0, 0, -FIXTURE_R],
      [0, -FIXTURE_DROP, 0], [FIXTURE_R, -FIXTURE_DROP, 0], [-FIXTURE_R, -FIXTURE_DROP, 0],
    ];
    const centres: number[] = [];
    for (const lamp of LAMPS) {
      const anchor = lamp.anchor;
      const origin: V = [anchor[0], anchor[1] - lamp.length, anchor[2]];
      centres.push(overview(origin)[0]);
      for (const [x, y, z] of samples) {
        const [px, py] = overview([origin[0] + x, origin[1] + y, origin[2] + z]);
        // Portrait intentionally crops the side stations and their lamps together.
        if (width >= height) assert.ok(px >= 24 && px <= width - 24, `${lamp.id} fixture too close to edge at x=${px.toFixed(1)}`);
        assert.ok(py >= -0.5 && py <= height + 0.5, `${lamp.id} fixture off screen at ${px.toFixed(0)},${py.toFixed(0)}`);
      }
    }
    // None hidden or stacked: left, mid and right keep their order on screen.
    assert.equal(centres.length, 3);
    assert.ok(centres[0] < centres[1] && centres[1] < centres[2], `lamp order ${centres.map((c) => c.toFixed(0)).join(", ")}`);
  });
}

test("each hanging lamp belongs to the same station in world space at every aspect", () => {
  assert.deepEqual(LAMPS.map((lamp) => lamp.station), STATIONS);
  for (const { station, anchor } of LAMPS) {
    const { center, normal } = SURFACES[station];
    assert.equal(anchor[1], 3, "the canopy is fixed to the ceiling");
    const [x, z] = [anchor[0] - center[0], anchor[2] - center[2]];
    assert.ok(Math.abs(x * normal[2] - z * normal[0]) < 1e-6, "the canopy is centred directly in front of its own station");
    assert.ok(x * normal[0] + z * normal[2] > 0.5, "the beam can illuminate the front of the station");
  }
});

test("a game cannot fullscreen over the open-in-new-tab link", () => {
  const src = readFileSync("components/room/Panels.tsx", "utf8");
  const allow = src.match(/allow=\{isGame \? "([^"]+)"/);
  assert.ok(allow, "game iframe allow list");
  assert.equal(allow[1].split("; ").includes("fullscreen"), false);
  assert.match(src, /Open in new tab/);
  // The link lives in the shell our Fullscreen button expands, not inside the iframe.
  const link = src.indexOf("Open in new tab");
  const frame = src.indexOf("<iframe");
  assert.ok(link > frame, "link follows the iframe so it stacks above it");
});

test("panelRect: a too-small panel grows down normally, up for the arcade", () => {
  const down = panelRect(100, 100, 500, 250, 844, 390);
  assert.deepEqual([down.top, down.height], [100, 318]);
  const up = panelRect(100, 100, 500, 250, 844, 390, true);
  assert.equal(up.top + up.height, 250, "bottom edge stays at the screen's bottom");
  assert.equal(up.top, TOP_PX);
});

test("every arcade tile and desk card has 16:9 art; the desk links out to public work only", () => {
  for (const g of games) assert.ok(g.image && g.image.width / g.image.height === 16 / 9, `${g.title} has tile art`);
  assert.ok(deskLinks.length >= 3);
  for (const p of deskLinks) {
    assert.match(p.url, /^https:\/\/(dotanv\.itch\.io|github\.com\/DotanVG)\//);
    if (p.sourceUrl) assert.match(p.sourceUrl, /^https:\/\/github\.com\/DotanVG\//);
  }
  for (const p of roomProjects) assert.ok(p.title && p.description && p.tags.length);
  assert.ok(selectedProjectImages["https://dotkemon.vercel.app/"]);
});

test("a portrait phone pivots the computer screen without lowering the bezel", () => {
  const tall = surfaceFor("computer", 390, 844);
  const wide = surfaceFor("computer", 844, 390);
  assert.ok(tall.h > tall.w && wide.w > wide.h);
  assert.ok(Math.abs((tall.center[1] - tall.h / 2) - (wide.center[1] - wide.h / 2)) < 1e-6);
  assert.equal(surfaceFor("computer", 768, 1024), SURFACES.computer);
});

test("the computer's hover rim turns with the pivot monitor", () => {
  for (const [width, height] of [[390, 844], [844, 390], [768, 1024]]) {
    const s = surfaceFor("computer", width, height);
    const { pos, rotZ } = deskRimPose(width, height);
    // The rim is drawn landscape (w x h); after its turn it must frame the screen it sits on.
    const turned = Math.abs(Math.sin(rotZ)) > 0.5;
    const [rw, rh] = turned ? [SURFACES.computer.h, SURFACES.computer.w] : [SURFACES.computer.w, SURFACES.computer.h];
    assert.deepEqual([rw, rh], [s.w, s.h]);
    assert.deepEqual(pos.slice(0, 2), s.center.slice(0, 2));
  }
});

test("computer overlay clamps to the projection and never grows into the dock", () => {
  assert.deepEqual(computerPanelRect(100, 95, 744, 275, 844, 390),
    { left: 100, top: 95, width: 644, height: 180 });
  assert.deepEqual(computerPanelRect(-25, -15, 425, 860, 390, 844),
    { left: 8, top: 12, width: 374, height: 748 });
});

test("embed chrome moves clear of the portrait room controls without growing the physical monitor", () => {
  const screen = { left: 11, top: 51, width: 368, height: 650 };
  const shell = embedChromeRect(screen, 844, 66, false);
  assert.equal(shell.top, 66);
  assert.equal(shell.top + shell.height, screen.top + screen.height);
  assert.equal(shell.width, screen.width);
});

test("landscape arcade keeps its usable game height with a separate toolbar", () => {
  const screen = { left: 222, top: 20, width: 400, height: 225 };
  const shell = embedChromeRect(screen, 390, 12, true);
  assert.ok(shell.top >= 12);
  assert.equal(shell.height - EMBED_CHROME_PX, screen.height);
  assert.ok(shell.top + shell.height <= 390 - dockPx(390));
});

test("supported games get cabinet launch modes, without broadening allowed origins", () => {
  const orbital = "https://orbital-breach.vercel.app/";
  assert.equal(roomPlayerUrl(orbital, "production"), orbital + "?mode=arcade");
  assert.equal(frameUrl(orbital, "production"), orbital);
  const countDawn = "https://count-dawn.vercel.app/";
  assert.equal(roomPlayerUrl(countDawn, "production"), countDawn + "?cabinet=1");
  assert.equal(frameUrl(countDawn, "production"), countDawn);
  const beatEmPie = "https://beat-em-pie.vercel.app/";
  assert.equal(roomPlayerUrl(beatEmPie, "production"), beatEmPie + "?cabinet=1");
  assert.equal(frameUrl(beatEmPie, "production"), beatEmPie);
  assert.deepEqual(roomCabinetActions(beatEmPie), ["Play / drop pie", "Dash", "Cycle pie", "Play / drop pie (button 4)"]);
  assert.equal(roomCabinetActions(orbital), undefined);
  const dotkemon = "https://dotkemon.vercel.app/";
  assert.equal(roomPlayerUrl(dotkemon, "production"), dotkemon + "?arcade=1");
  assert.equal(frameUrl(dotkemon, "production"), dotkemon);
  assert.deepEqual([0, 1, 2, 4, 8, 12, 15].map((mask) => roomCabinetWireButtons(dotkemon, mask)), [0, 1, 2, 4, 8, 12, 15]);
  assert.deepEqual(roomCabinetActions(dotkemon, dotkemon + "?arcade=1"), ["Attack / confirm", "Special / cancel", "Jump / confirm", "Shield / start"]);
  assert.deepEqual(roomCabinetActions(dotkemon, "https://dotkemon-git-staging-dotanvgs-projects.vercel.app/?mode=arcade"), roomCabinetActions(dotkemon));
  for (const untrusted of [dotkemon, "https://dotkemon-pr47-dotanvgs-projects.vercel.app/?arcade=1", "https://dotkemon.vercel.app.example.net/?arcade=1"]) {
    assert.equal(roomCabinetActions(dotkemon, untrusted), undefined);
  }
  for (const item of [...games, ...deskProjects].filter(({ url }) => ![orbital, countDawn, beatEmPie, dotkemon].includes(url))) {
    assert.equal(roomPlayerUrl(item.url, "production"), item.url);
  }
});

test("only the exact staging parent and preview staging build use the dedicated Dotkemon cabinet", (t) => {
  const publicGame = "https://dotkemon.vercel.app/";
  const host = "https://dotanv-git-staging-dotanvgs-projects.vercel.app";
  const stage = "https://dotkemon-git-staging-dotanvgs-projects.vercel.app/";
  const oldFlag = process.env.NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES;
  const oldOverride = process.env.NEXT_PUBLIC_ROOM_DOTKEMON;
  t.after(() => {
    if (oldFlag === undefined) delete process.env.NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES;
    else process.env.NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES = oldFlag;
    if (oldOverride === undefined) delete process.env.NEXT_PUBLIC_ROOM_DOTKEMON;
    else process.env.NEXT_PUBLIC_ROOM_DOTKEMON = oldOverride;
  });
  process.env.NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES = "1";
  process.env.NEXT_PUBLIC_ROOM_DOTKEMON = stage;
  const buildParent = dotkemonStagingParent("preview", "staging");
  assert.equal(buildParent, host);
  assert.equal(dotkemonStagingParent("production", "staging"), "");
  assert.equal(dotkemonStagingParent("preview", "other"), "");
  assert.equal(dotkemonStagingParent("preview"), "");
  assert.equal(roomPlayerUrl(publicGame, "production", host, buildParent), publicGame + "?arcade=1");
  for (const other of ["", "https://dotanv.vercel.app", "https://custom.example", host + ".example", host.replace("https:", "http:")]) {
    assert.equal(roomPlayerUrl(publicGame, "preview", other, buildParent), publicGame + "?arcade=1");
  }
  assert.equal(roomPlayerUrl(publicGame, "preview", host, ""), publicGame + "?arcade=1");
  const launch = roomPlayerUrl(publicGame, "preview", host, buildParent);
  assert.equal(launch, stage + "?mode=arcade");
  assert.equal(frameUrl(publicGame, "preview"), publicGame);
  assert.deepEqual(roomCabinetActions(publicGame, launch), roomCabinetActions(publicGame));
  assert.ok(roomFrameOrigins("preview", false, true).includes(new URL(stage).origin));
  assert.ok(!roomFrameOrigins("preview").includes(new URL(stage).origin));
  assert.ok(!roomFrameOrigins("production", false, true).includes(new URL(stage).origin));
  for (const unexpected of [
    stage, stage + "?arcade=1", stage + "?mode=arcade&join=abc",
    publicGame + "?mode=arcade", "https://dotkemon-pr47-dotanvgs-projects.vercel.app/?mode=arcade",
  ]) {
    assert.equal(roomCabinetActions(publicGame, unexpected), undefined);
  }
});

test("short landscape cabinet controls stay outside the picture and away from the dock", () => {
  for (const [width, height, frame] of [
    [844, 390, { left: 221, top: 56, width: 402, height: 274 }],
    [568, 320, { left: 119, top: 20, width: 330, height: 240 }],
  ] as const) {
    const layout = cabinetGutterLayout(frame, width, height)!;
    assert.ok(layout);
    const [stick, ...buttons] = layout.points;
    assert.ok(stick[0] + layout.stick / 2 <= 0);
    assert.ok(stick[0] - layout.stick / 2 >= -frame.left);
    assert.equal(buttons.length, 4);
    for (const [x, y] of buttons) {
      assert.ok(x - layout.button / 2 >= frame.width);
      assert.ok(frame.left + x + layout.button / 2 <= width);
      assert.ok(frame.top + y - layout.button / 2 >= 0);
      assert.ok(frame.top + y + layout.button / 2 < height - compactDock(height));
    }
  }
  assert.equal(cabinetGutterLayout({ left: 8, top: 200, width: 360, height: 200 }, 390, 844), null);
});
