// Station layout and camera framing for the room. Pure math, no three.js, so it runs under Node tests.

export type StationId = "arcade" | "computer" | "whiteboard";
export type Vec3 = [number, number, number];

/** Keyboard and dock order: left to right as seen from the overview. */
export const STATIONS: StationId[] = ["arcade", "computer", "whiteboard"];

export const STATION_LABEL: Record<StationId, string> = {
  arcade: "Arcade",
  computer: "Computer",
  whiteboard: "Whiteboard",
};

export const FOV = 45;
/** CSS pixels kept clear at the bottom of the viewport for the dock (smaller on short landscape phones). */
export const dockPx = (height: number) => (height < 500 ? 60 : 84);
export const TOP_PX = 12;

/**
 * A flat rectangle the camera frames head-on: centre, facing direction, up, size in metres.
 * `below` widens the framing under the rectangle (the arcade's joystick and buttons) without
 * changing the rectangle the station panel is pinned to.
 */
export type Surface = { center: Vec3; normal: Vec3; up: Vec3; w: number; h: number; below?: number };

export const ARCADE = { pos: [-2.35, 0, -2.15] as Vec3, rotY: 0.55, screenTilt: 0.2 };
const tilt = ARCADE.screenTilt;
const sinR = Math.sin(ARCADE.rotY);
const cosR = Math.cos(ARCADE.rotY);
/** Local cabinet point -> world (rotation about Y, then translate). */
export function arcadeToWorld([x, y, z]: Vec3): Vec3 {
  return [ARCADE.pos[0] + x * cosR + z * sinR, ARCADE.pos[1] + y, ARCADE.pos[2] - x * sinR + z * cosR];
}
const arcadeDir = ([x, y, z]: Vec3): Vec3 => [x * cosR + z * sinR, y, -x * sinR + z * cosR];
export const ARCADE_SCREEN_LOCAL = { center: [0, 1.36, 0.215] as Vec3, w: 0.6, h: 0.45 };
/** Extra framing under the arcade screen so the joystick and buttons stay in view. */
export const ARCADE_CONTROLS_BELOW = 0.16;

/** Freestanding whiteboard in the right-back corner, mirroring the cabinet. */
export const WHITEBOARD = { pos: [2.3, 1.45, -1.95] as Vec3, rotY: -0.6, w: 2.1, h: 1.2 };

export const WHITEBOARD_MARKER_Y = -WHITEBOARD.h / 2 - 0.022;
export const WHITEBOARD_MARKER_DEPTH = 0.07;
export function whiteboardToWorld([x, y, z]: Vec3): Vec3 {
  const sin = Math.sin(WHITEBOARD.rotY);
  const cos = Math.cos(WHITEBOARD.rotY);
  return [WHITEBOARD.pos[0] + x * cos + z * sin, WHITEBOARD.pos[1] + y, WHITEBOARD.pos[2] - x * sin + z * cos];
}

export const SURFACES: Record<StationId, Surface> = {
  arcade: {
    center: arcadeToWorld(ARCADE_SCREEN_LOCAL.center),
    normal: arcadeDir([0, Math.sin(tilt), Math.cos(tilt)]),
    up: arcadeDir([0, Math.cos(tilt), -Math.sin(tilt)]),
    w: ARCADE_SCREEN_LOCAL.w,
    h: ARCADE_SCREEN_LOCAL.h,
    below: ARCADE_CONTROLS_BELOW,
  },
  computer: { center: [0.25, 1.14, -2.6], normal: [0, 0, 1], up: [0, 1, 0], w: 0.92, h: 0.52 },
  whiteboard: {
    center: WHITEBOARD.pos,
    normal: [Math.sin(WHITEBOARD.rotY), 0, Math.cos(WHITEBOARD.rotY)],
    up: [0, 1, 0],
    w: WHITEBOARD.w,
    h: WHITEBOARD.h,
    below: 0.15,
  },
};

/** A pivot monitor on portrait phones; keep its lower edge aligned with the stand. */
const deskLandscape = SURFACES.computer;
const deskPortrait: Surface = {
  ...deskLandscape,
  center: [deskLandscape.center[0], deskLandscape.center[1] + (deskLandscape.w - deskLandscape.h) / 2, deskLandscape.center[2]],
  w: deskLandscape.h,
  h: deskLandscape.w,
};

export function computerPortrait(width: number, height: number) {
  return width < 600 && height > width;
}

export function surfaceFor(station: StationId, width: number, height: number): Surface {
  return station === "computer" && computerPortrait(width, height) ? deskPortrait : SURFACES[station];
}

/** The computer's hover rim follows the pivot monitor: a quarter turn about the screen centre in portrait. */
export function deskRimPose(width: number, height: number) {
  const s = surfaceFor("computer", width, height);
  return { pos: [s.center[0], s.center[1], s.center[2] + 0.004] as Vec3, rotZ: s.h > s.w ? Math.PI / 2 : 0 };
}

/** Unlike the arcade/whiteboard, the computer must not enlarge beyond its physical screen. */
export function computerPanelRect(x0: number, y0: number, x1: number, y1: number, width: number, height: number) {
  const left = Math.min(Math.max(0, width - 8), Math.max(8, x0));
  const top = Math.min(Math.max(0, height - dockPx(height)), Math.max(TOP_PX, y0));
  return {
    left,
    top,
    width: Math.max(0, Math.min(width - 8, x1) - left),
    height: Math.max(0, Math.min(height - dockPx(height), y1) - top),
  };
}

/** Room-wide frame for the overview: looks in from the open front side. */
const OVERVIEW: Surface = { center: [0, 1.2, -1.6], normal: [0, 0.15, 0.989], up: [0, 0.989, -0.15], w: 7.5, h: 2.5 };

export function cycleStation(current: StationId | null, dir: 1 | -1): StationId {
  if (current === null) return dir === 1 ? STATIONS[0] : STATIONS[STATIONS.length - 1];
  const i = STATIONS.indexOf(current);
  return STATIONS[(i + dir + STATIONS.length) % STATIONS.length];
}

/** Distance at which a w x h rectangle (times margin) fits a perspective view. */
export function fitDistance(w: number, h: number, fovDeg: number, aspect: number, margin = 1.08): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return margin * Math.max(h / (2 * t), w / (2 * t * aspect));
}

/**
 * Camera pose that shows the surface head-on, centred in the part of the
 * viewport the dock leaves free.
 */
export function poseFor(station: StationId | null, width: number, height: number, fovDeg = FOV, lower = false) {
  const s: Surface = station === "arcade" && lower ? {
    center: arcadeToWorld([0, 0.27, 0.45]),
    normal: arcadeDir([0, Math.sin(0.38), Math.cos(0.38)]),
    up: arcadeDir([0, Math.cos(0.38), -Math.sin(0.38)]),
    w: 0.59, h: 0.92,
  } : station ? surfaceFor(station, width, height) : OVERVIEW;
  const below = s.below ?? 0;
  const dock = dockPx(height);
  const freeH = Math.max(1, height - dock - TOP_PX);
  // Height must fit the free band (freeH of height); width uses the full viewport.
  const fit = fitDistance(s.w, ((s.h + below) * height) / freeH, fovDeg, width / height, station ? 1.06 : 1);
  // Tall phone screens would back the overview out of the room; crop the sides instead.
  const d = station ? fit : Math.min(fit, 6);
  // Visible world height at d covers the full viewport; move the frame up by the dock's share.
  const visibleH = 2 * d * Math.tan((fovDeg * Math.PI) / 360);
  const shift = (((dock - TOP_PX) / 2) / height) * visibleH;
  const target: Vec3 = [0, 1, 2].map((i) => s.center[i] - s.up[i] * (shift + below / 2)) as Vec3;
  const position: Vec3 = [0, 1, 2].map((i) => target[i] + s.normal[i] * d) as Vec3;
  return { position, target };
}

/** Half the horizontal field of view (radians) at this aspect. */
const halfFovX = (fovDeg: number, aspect: number) => Math.atan(Math.tan((fovDeg * Math.PI) / 360) * aspect);

/**
 * How far the overview may turn either way (radians): enough to bring each side of the room
 * into view where the overview crops it (portrait phones), zero where the whole room fits.
 */
export function overviewYawLimit(width: number, height: number, fovDeg = FOV, zoom = 1) {
  const { position, target } = poseFor(null, width, height, fovDeg);
  const d = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
  const depth = Math.abs(position[2] - target[2]);
  const edgeWorldYaw = Math.atan((OVERVIEW.w / 2) / depth);
  const frustumWorldYaw = Math.atan(Math.tan(halfFovX(fovDeg, width / height)) / (zoom * depth / d));
  const limit = edgeWorldYaw - frustumWorldYaw;
  if (limit <= 1e-6) return 0;
  // Portrait phones crop the side walls; allow up to five extra degrees to inspect them.
  const portraitAllowance = width < 600 ? Math.min(1, Math.max(0, (1 - width / height) * 2)) * Math.PI / 36 : 0;
  return Math.min(edgeWorldYaw, limit + portraitAllowance);
}

/**
 * Overview yaw after a horizontal drag of `dx` CSS px from `startYaw`: the room follows the
 * finger (positive turns the view left), clamped so it never spins past the walls.
 */
export function dragYaw(startYaw: number, dx: number, width: number, height: number, fovDeg = FOV, zoom = 1) {
  const limit = overviewYawLimit(width, height, fovDeg, zoom);
  const half = Math.atan(Math.tan(halfFovX(fovDeg, width / height)) / zoom);
  const yaw = startYaw + (dx * 2 * half) / Math.max(1, width);
  return Math.min(limit, Math.max(-limit, yaw));
}

export const OVERVIEW_WIDEST_ZOOM = 0.72;
export const OVERVIEW_MAX_ZOOM = 2.7;

/** Tilt only when close enough to inspect the room. Bound the frustum at the room's
 * open front (floor y=0, ceiling y=3, front z=3.2) and cap rotation to stay comfortable.
 * The camera remains outside/inside its original safe pose; this is optical zoom, not dolly. */
export function overviewPitchBounds(width: number, height: number, fovDeg = FOV, zoom = 1): [number, number] {
  const limit = Math.min(0.45, Math.max(0, (zoom - 1) * 0.45));
  if (!limit) return [0, 0];
  const { position, target } = poseFor(null, width, height, fovDeg);
  const base = Math.atan2(target[1] - position[1], Math.hypot(target[0] - position[0], target[2] - position[2]));
  const depth = Math.max(0.05, position[2] - 3.2);
  const half = Math.atan(Math.tan(fovDeg * Math.PI / 360) / zoom);
  return [
    Math.min(0, Math.max(-limit, Math.atan2(-position[1], depth) + half - base)),
    Math.max(0, Math.min(limit, Math.atan2(3 - position[1], depth) - half - base)),
  ];
}

/** Vertical drag follows the pointer, matching the horizontal room pan. */
export function dragPitch(startPitch: number, dy: number, width: number, height: number, fovDeg = FOV, zoom = 1) {
  const [min, max] = overviewPitchBounds(width, height, fovDeg, zoom);
  const half = Math.atan(Math.tan(fovDeg * Math.PI / 360) / zoom);
  return Math.min(max, Math.max(min, startPitch + (dy * 2 * half) / Math.max(1, height)));
}

/** Match the change in separation, with room to zoom out without losing the room entirely. */
export function pinchZoom(startZoom: number, startDistance: number, distance: number) {
  return Math.min(OVERVIEW_MAX_ZOOM, Math.max(OVERVIEW_WIDEST_ZOOM, startZoom * distance / Math.max(1, startDistance)));
}

/**
 * A slide that started on the dock is called off only once the finger is in the top half of
 * the screen. Anywhere lower, even well off the rail, the slide keeps choosing by x.
 */
export function dockSlideCancelled(y: number, viewportHeight: number) {
  return y < viewportHeight / 2;
}

/** Dock segment under a point: the rail's whole width splits into equal, gapless slots. */
export function dockSegment(x: number, left: number, width: number, count = STATIONS.length) {
  return Math.min(count - 1, Math.max(0, Math.floor(((x - left) / Math.max(1, width)) * count)));
}

/**
 * Where the open station panel goes, from the surface's projected bounds (CSS px). On small
 * screens a panel gets at least ~320 px of height: it normally grows down, but the arcade's
 * grows up over the marquee so its joystick and buttons below stay visible.
 */
export function panelRect(x0: number, y0: number, x1: number, y1: number, width: number, height: number, growUp = false) {
  const left = Math.max(8, x0);
  const w = Math.min(width - 8, x1) - left;
  const dock = dockPx(height);
  const minH = Math.min(320, height - dock - TOP_PX);
  let top = Math.max(TOP_PX, y0);
  const bottom = Math.min(height - dock, y1);
  if (!growUp) return { left, top, width: w, height: Math.max(bottom - top, minH) };
  if (bottom - top < minH) top = Math.max(TOP_PX, bottom - minH);
  return { left, top, width: w, height: bottom - top };
}

export const EMBED_CHROME_PX = 48;

/** Short landscape has no deck band left above the station dock. Put controls
 * in the side gutters instead of covering the game, Back, or station buttons. */
export function cabinetGutterLayout(frame: {left: number; top: number; width: number; height: number}, width: number, height: number) {
  if (width <= height || height >= 500 || height - dockPx(height) - frame.top - frame.height >= 54) return null;
  const leftSpace = frame.left;
  const rightSpace = width - frame.left - frame.width;
  // Two columns on most current phones. A single column fits older, narrower ones.
  const cols = rightSpace >= 108 ? 2 : 1;
  const button = Math.max(28, Math.min(44, Math.floor((rightSpace - 12) / cols) - (cols === 1 ? 0 : 4)));
  const nRows = 4 / cols;
  const totalH = nRows * button + (nRows - 1) * 4;
  const totalW = cols * button + (cols - 1) * 4;
  const bandEnd = height - dockPx(height);
  const y0 = Math.max(8, Math.min(bandEnd - totalH - 4, frame.top + (frame.height - totalH) / 2));
  const x0 = frame.width + (rightSpace - totalW) / 2;
  return {
    button,
    stick: Math.max(30, Math.min(52, leftSpace - 12)),
    points: [[-leftSpace / 2, y0 + totalH / 2 - frame.top], ...Array.from({ length: 4 }, (_, i) => [
      x0 + button / 2 + (i % cols) * (button + 4),
      y0 + button / 2 + Math.floor(i / cols) * (button + 4) - frame.top,
    ])],
  };
}

/** Keep controls out of the iframe and below any fixed room navigation in portrait. */
export function embedChromeRect(
  screen: { left: number; top: number; width: number; height: number },
  height: number,
  safeTop: number,
  preserveGameHeight: boolean,
  fitLandscapeGame = false,
) {
  const frameTop = Math.max(screen.top, safeTop + EMBED_CHROME_PX);
  const frameBottom = preserveGameHeight
    ? Math.min(height - dockPx(height), frameTop + screen.height)
    : screen.top + screen.height;
  const top = frameTop - EMBED_CHROME_PX;
  const playerHeight = Math.max(EMBED_CHROME_PX, frameBottom - top);
  // Reserve the rail and toolbar first, then fit the picture without stretching it.
  if (fitLandscapeGame) {
    const width = Math.min(screen.width, (playerHeight - EMBED_CHROME_PX) * GAME_ASPECT);
    return { left: screen.left + (screen.width - width) / 2, top, width, height: EMBED_CHROME_PX + width / GAME_ASPECT };
  }
  return { ...screen, top, height: playerHeight };
}


/** 16:9 game picture. Short landscape phones need at least 400×200 of it. */
export const GAME_ASPECT = 16 / 9;

/**
 * On a short landscape screen the arcade glass projects too small (the camera
 * backs up to keep the joystick in frame). Grow that panel to a 16:9 game
 * frame at least 400×200, keeping its bottom edge so the controls stay below.
 */
export function fitGameFrame(
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
) {
  if (!(height < 500 && width > height)) return rect;
  const bottom = rect.top + rect.height;
  const maxW = Math.max(1, width - 16);
  let frameH = Math.max(rect.height, 400 / GAME_ASPECT);
  let frameW = frameH * GAME_ASPECT;
  if (frameW > maxW) {
    frameW = maxW;
    frameH = frameW / GAME_ASPECT;
  }
  let top = bottom - frameH;
  if (top < TOP_PX) {
    top = TOP_PX;
    frameH = Math.max(1, bottom - top);
    frameW = Math.min(maxW, frameH * GAME_ASPECT);
    frameH = frameW / GAME_ASPECT;
    top = bottom - frameH;
    if (top < TOP_PX) top = TOP_PX;
  }
  const cx = rect.left + rect.width / 2;
  let left = cx - frameW / 2;
  if (left < 8) left = 8;
  if (left + frameW > width - 8) left = Math.max(8, width - 8 - frameW);
  return { left, top, width: frameW, height: frameH };
}
