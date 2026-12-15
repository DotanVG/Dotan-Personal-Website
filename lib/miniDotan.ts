export type PetState =
  | "idle"
  | "greeting"
  | "hopping"
  | "speaking"
  | "contact-open"
  | "submitting"
  | "success"
  | "error"
  | "hidden";

export const cycles = {
  left: { row: 2, times: [120, 120, 120, 120, 120, 120, 120, 220] },
  right: { row: 1, times: [120, 120, 120, 120, 120, 120, 120, 220] },
  idle: { row: 0, times: [280, 110, 110, 140, 140, 320] },
  greeting: { row: 3, times: [140, 140, 140, 280] },
  hopping: { row: 4, times: [140, 140, 140, 140, 280] },
  submitting: { row: 7, times: [120, 120, 120, 120, 120, 220] },
  success: { row: 3, times: [140, 140, 140, 280] },
  error: { row: 5, times: [140, 140, 140, 140, 140, 140, 140, 240] },
} as const;

export function clampPetDrag(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin: number,
) {
  const left = Math.max(margin, Math.min(x, viewportWidth - width - margin));
  const top = Math.max(72, Math.min(y, viewportHeight - height - margin));
  return {
    left,
    top,
    edge: top + height / 2 < viewportHeight / 2 ? ("top" as const) : ("bottom" as const),
    side:
      left + width / 2 < viewportWidth / 2
        ? ("left" as const)
        : ("right" as const),
  };
}

/**
 * Touch drag: his feet 40 px above the fingertip, centred on it, so the finger
 * never covers him. Clamped at the edges; never flipped below the finger.
 */
export function liftTarget(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  return clampPetDrag(
    x - width / 2,
    y - 40 - height,
    width,
    height,
    viewportWidth,
    viewportHeight,
    24,
  );
}

export function lookPose(
  dx: number,
  dy: number,
  previous: number | null,
  hysteresis = 15,
): number | null {
  if (Math.hypot(dx, dy) < 48) return null;
  const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  if (
    previous !== null &&
    Math.abs(((angle - previous * 22.5 + 540) % 360) - 180) < hysteresis
  )
    return previous;
  return Math.round(angle / 22.5) % 16;
}

/** Walk while dragged: frames follow the finger's distance, so his feet don't slide. */
export type Walk = {
  dir: 1 | -1; // 1 = right
  x: number; // horizontal travel since the walk began, px
  far: number; // furthest x reached in the current direction
  turned: number; // time of the last turn, ms
  travel: number; // px since the last frame
  col: number;
  at: number; // time of the last frame, ms
  mx: number; // |dx| and |dy| over roughly the last 32 px of path
  my: number;
  carried: boolean; // mostly vertical drag: dangle instead of walking
};

export const startWalk = (dir: 1 | -1): Walk => ({
  dir,
  x: 0,
  far: 0,
  turned: -Infinity,
  travel: 0,
  col: 0,
  at: -Infinity,
  mx: 0,
  my: 0,
  carried: false,
});

export function walkStep(w: Walk, dx: number, dy: number, now: number): Walk {
  const x = w.x + dx;
  let { dir, far, turned, travel, col, at, mx, my } = w;
  far = dir > 0 ? Math.max(far, x) : Math.min(far, x);
  // Turn only after 16 px back from the furthest point, not on finger jitter.
  if ((far - x) * dir >= 16 && now - turned >= 120) {
    dir = dir > 0 ? -1 : 1;
    far = x;
    turned = now;
  }
  mx += Math.abs(dx);
  my += Math.abs(dy);
  const path = mx + my;
  if (path > 32) {
    mx *= 32 / path;
    my *= 32 / path;
  }
  const carried = w.carried ? mx <= my : path >= 32 && my > 2 * mx;
  // Walking follows horizontal travel; carried up or down, he jumps along with
  // the vertical travel instead.
  travel += Math.abs(carried ? dy : dx);
  // One frame per 12 px, at most one per 60 ms; distance beyond that is dropped.
  if (travel >= 12 && now - at >= 60) {
    col = (col + 1) % 120; // Whole walk (8), jump (5) and flight (6) cycles.
    travel = 0;
    at = now;
  }
  return { dir, x, far, turned, travel, col, at, mx, my, carried };
}

/**
 * [row, col] for a drag. `still` (quiet + reduced motion) holds one frame facing
 * the way; `calm` (reduced motion) holds the airborne frame instead of jumping.
 */
export function walkFrame(
  w: Walk,
  still = false,
  calm = false,
): [number, number] {
  const row = w.dir > 0 ? cycles.right.row : cycles.left.row;
  if (still) return [row, 0];
  if (w.carried)
    return [cycles.hopping.row, calm ? 1 : w.col % cycles.hopping.times.length];
  return [row, w.col % cycles.right.times.length];
}

export type Box = { x: number; y: number; width: number; height: number };

/** Document position from offsetTop, ignoring CSS transforms and scroll. */
export function restingBox(el: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y, width: el.offsetWidth, height: el.offsetHeight };
}

/** Width changes and large height changes reposition; a URL-bar resize does not. */
export function shouldReposition(prevWidth: number, prevHeight: number, nextWidth: number, nextHeight: number) {
  if (nextWidth !== prevWidth) return true;
  return Math.abs(nextHeight - prevHeight) >= 150;
}

/** Lift above the keyboard only while an input in the bubble is focused. */
export function keyboardLift(layoutHeight: number, visualHeight: number, offsetTop: number, typing: boolean) {
  if (!typing) return 0;
  return Math.max(0, Math.round(layoutHeight - visualHeight - offsetTop));
}

/** Gap between the bubble's resting bottom and the hero CTA row. */
export const CTA_GAP = 12;

/**
 * Padding so the footer can scroll clear of the bubble, capped so the footer
 * stays below the sticky nav. Only the real vertical overlap is padded.
 */
export function bubblePad(input: {
  viewportHeight: number;
  navBottom: number;
  footerHeight: number;
  bubbleTop: number;
  bubbleBottom: number;
}) {
  const footerTop = input.viewportHeight - input.footerHeight;
  const overlaps = input.bubbleBottom > footerTop && input.bubbleTop < input.viewportHeight;
  if (!overlaps) return 0;
  // One overlap-height is not enough when the bubble also extends above the
  // footer: lift until the footer's bottom meets the bubble's top, then cap
  // so the footer stays below the sticky nav.
  const lift = Math.max(0, input.viewportHeight - input.bubbleTop);
  const cap = Math.max(0, input.viewportHeight - input.navBottom - input.footerHeight - 8);
  return Math.min(Math.ceil(lift), Math.floor(cap));
}

export type TailSide = "top" | "bottom" | "left" | "right";

export type Viewport = {
  width: number;
  height: number;
  insetTop?: number;
  insetRight?: number;
  insetBottom?: number;
  insetLeft?: number;
};

export const PET_GAP = 10;
const VIEW_PAD = 12;
const TAIL = 16;
/** Current side stays until it has under this much room, or another side leads by TRAVEL. */
const DEAD_BAND = 32;
const TRAVEL = 48;
const FLIP_DWELL = 200;

export type SpeechPlacement = {
  side: TailSide;
  x: number;
  y: number;
  tail: number;
  /** Max bubble height that still clears the hero CTAs, when the natural one cannot. */
  cap?: number;
  anchor: { x: number; y: number };
};

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function rawOrigin(pet: Box, size: { width: number; height: number }, side: TailSide) {
  const cx = pet.x + pet.width / 2 - size.width / 2;
  const cy = pet.y + pet.height / 2 - size.height / 2;
  switch (side) {
    case "bottom":
      return { x: cx, y: pet.y - PET_GAP - size.height };
    case "top":
      return { x: cx, y: pet.y + pet.height + PET_GAP };
    case "right":
      return { x: pet.x - PET_GAP - size.width, y: cy };
    case "left":
      return { x: pet.x + pet.width + PET_GAP, y: cy };
  }
}

function clampBox(
  origin: { x: number; y: number },
  size: { width: number; height: number },
  vp: Viewport,
) {
  const minX = (vp.insetLeft ?? 0) + VIEW_PAD;
  const minY = (vp.insetTop ?? 0) + VIEW_PAD;
  const maxX = vp.width - (vp.insetRight ?? 0) - VIEW_PAD - size.width;
  const maxY = vp.height - (vp.insetBottom ?? 0) - VIEW_PAD - size.height;
  return {
    x: Math.min(Math.max(origin.x, minX), Math.max(minX, maxX)),
    y: Math.min(Math.max(origin.y, minY), Math.max(minY, maxY)),
  };
}

function inside(box: Box, vp: Viewport) {
  const minX = (vp.insetLeft ?? 0) + VIEW_PAD - 0.5;
  const minY = (vp.insetTop ?? 0) + VIEW_PAD - 0.5;
  const maxX = vp.width - (vp.insetRight ?? 0) - VIEW_PAD + 0.5;
  const maxY = vp.height - (vp.insetBottom ?? 0) - VIEW_PAD + 0.5;
  return box.x >= minX && box.y >= minY && box.x + box.width <= maxX && box.y + box.height <= maxY;
}

function room(pet: Box, vp: Viewport, side: TailSide) {
  switch (side) {
    case "bottom":
      return pet.y - (vp.insetTop ?? 0);
    case "top":
      return vp.height - (vp.insetBottom ?? 0) - (pet.y + pet.height);
    case "right":
      return pet.x - (vp.insetLeft ?? 0);
    case "left":
      return vp.width - (vp.insetRight ?? 0) - (pet.x + pet.width);
  }
}

function tailAlong(side: TailSide, origin: { x: number; y: number }, size: { width: number; height: number }, pet: Box) {
  const along =
    side === "top" || side === "bottom"
      ? pet.x + pet.width / 2 - origin.x - TAIL / 2
      : pet.y + pet.height / 2 - origin.y - TAIL / 2;
  const margin = 8;
  const limit = (side === "top" || side === "bottom" ? size.width : size.height) - margin - TAIL;
  return Math.min(Math.max(along, margin), Math.max(margin, limit));
}

/**
 * Side from the pet and the viewport only. The bubble's own size must not
 * feed back into the next choice. `elapsedMs` is time since the last flip;
 * omit it when dwell does not apply.
 */
function sideNeed(side: TailSide, size: { width: number; height: number }) {
  return (side === "top" || side === "bottom" ? size.height : size.width) + PET_GAP;
}

export function chooseTailSide(
  pet: Box,
  viewport: Viewport,
  current: TailSide | null,
  elapsedMs = Number.POSITIVE_INFINITY,
  size: { width: number; height: number } = { width: 280, height: 160 },
  anchor: { x: number; y: number } | null = null,
): { side: TailSide; anchor: { x: number; y: number } } {
  const score = (side: TailSide) => room(pet, viewport, side);
  const order: TailSide[] = ["bottom", "left", "right", "top"];
  let best: TailSide = order[0];
  for (const side of order) if (score(side) > score(best)) best = side;
  if (viewport.height <= 500 && (best === "top" || best === "bottom")) {
    best = score("right") >= score("left") ? "right" : "left";
  }
  const center = { x: pet.x + pet.width / 2, y: pet.y + pet.height / 2 };
  if (!current || current === best) return { side: best, anchor: center };
  const shortfall = sideNeed(current, size) - score(current);
  if (shortfall >= DEAD_BAND) return { side: best, anchor: center };
  const travel = anchor ? Math.hypot(center.x - anchor.x, center.y - anchor.y) : 0;
  // The other side is ahead, but the pet has to travel 48px and wait 200ms.
  // Until then the anchor stays put, so a ±10px wiggle never arrives.
  if (score(best) > score(current) && elapsedMs >= FLIP_DWELL && travel >= TRAVEL) {
    return { side: best, anchor: center };
  }
  return { side: current, anchor: score(best) > score(current) && anchor ? anchor : center };
}

/** Place the speech bubble on a side of the pet. `side` is the tail's side. */
export function placeSpeechBubble(input: {
  pet: Box;
  size: { width: number; height: number };
  viewport: Viewport;
  ctas?: Box[];
  current?: TailSide | null;
  /** Milliseconds since the current side was chosen. Omit to ignore dwell. */
  elapsedMs?: number;
  /** Pet center when the current side was chosen, or when it was last still winning. */
  anchor?: { x: number; y: number } | null;
  /** At rest, keep the bubble's bottom 12px above the hero CTAs and above `floor`. */
  parkAbove?: boolean;
  /** Lowest viewport y the bubble's bottom may reach (the footer's top at max scroll). */
  floor?: number;
}): SpeechPlacement {
  const ctas = input.ctas ?? [];
  const short = input.viewport.height <= 500;
  const choice = chooseTailSide(
    input.pet,
    input.viewport,
    input.current ?? null,
    input.elapsedMs,
    input.size,
    input.anchor,
  );
  const side = choice.side;
  const laid = (["bottom", "left", "right", "top"] as TailSide[]).map((item) => {
    const origin = clampBox(rawOrigin(input.pet, input.size, item), input.size, input.viewport);
    const box: Box = { ...origin, width: input.size.width, height: input.size.height };
    const ctaOverlap = ctas.reduce((sum, cta) => {
      if (!overlaps(box, cta)) return sum;
      const w = Math.min(box.x + box.width, cta.x + cta.width) - Math.max(box.x, cta.x);
      const h = Math.min(box.y + box.height, cta.y + cta.height) - Math.max(box.y, cta.y);
      return sum + Math.max(0, w) * Math.max(0, h);
    }, 0);
    return { side: item, box, fits: inside(box, input.viewport), ctaOverlap, room: room(input.pet, input.viewport, item) };
  });
  let chosen = laid.find((item) => item.side === side) ?? laid[0];
  const adjacent = laid.filter((item) => item.fits && !overlaps(item.box, input.pet));
  if (overlaps(chosen.box, input.pet) && adjacent.length) {
    chosen = adjacent.sort((a, b) => b.room - a.room)[0];
  }
  if (!input.parkAbove && chosen.ctaOverlap > 0) {
    const clear = adjacent.filter((item) => item.ctaOverlap === 0).sort((a, b) => b.room - a.room);
    if (clear.length) chosen = clear[0];
  }
  let cap: number | undefined;
  if (short) {
    const minY = (input.viewport.insetTop ?? 0) + VIEW_PAD;
    const maxBottom = input.viewport.height - (input.viewport.insetBottom ?? 0) - VIEW_PAD;
    const available = Math.max(44, Math.floor(maxBottom - minY));
    const height = Math.min(input.size.height, available);
    const y = Math.min(Math.max(chosen.box.y, minY), Math.max(minY, maxBottom - height));
    chosen = { ...chosen, box: { ...chosen.box, y } };
    // A fixed height keeps the pinned actions from jumping when the web font arrives.
    cap = available;
  } else if (input.parkAbove && (ctas.length || input.floor != null)) {
    const ctaLimit = ctas.length ? Math.min(...ctas.map((cta) => cta.y)) - CTA_GAP : Infinity;
    const limit = Math.min(ctaLimit, input.floor ?? Infinity);
    const minY = (input.viewport.insetTop ?? 0) + VIEW_PAD;
    const clears = (box: Box) => box.y + box.height <= limit + 0.5;
    if (!clears(chosen.box)) {
      const clear = laid
        .filter((item) => item.fits && item.ctaOverlap === 0 && clears(item.box))
        .sort((a, b) => b.room - a.room);
      if (clear.length) {
        chosen = clear[0];
      } else {
        const above = laid.find((item) => item.side === "bottom") ?? chosen;
        const top = Math.min(limit, input.pet.y - PET_GAP);
        const available = Math.floor(top - minY);
        if (available >= 44) {
          const height = Math.min(input.size.height, available);
          chosen = { ...above, box: { ...above.box, y: Math.max(minY, top - height) } };
          if (height < input.size.height - 1) cap = height;
        }
      }
    }
  }
  return {
    side: chosen.side,
    x: chosen.box.x,
    y: chosen.box.y,
    tail: tailAlong(chosen.side, chosen.box, input.size, input.pet),
    cap,
    anchor: choice.anchor,
  };
}

/** Where the tail tip sits, 8px outside the bubble edge. */
export function tailTip(bubble: Box, side: TailSide, tail: number) {
  switch (side) {
    case "bottom":
      return { x: bubble.x + tail + TAIL / 2, y: bubble.y + bubble.height + 8 };
    case "top":
      return { x: bubble.x + tail + TAIL / 2, y: bubble.y - 8 };
    case "right":
      return { x: bubble.x + bubble.width + 8, y: bubble.y + tail + TAIL / 2 };
    case "left":
      return { x: bubble.x - 8, y: bubble.y + tail + TAIL / 2 };
  }
}

/** Degrees between the tail's outward aim and the line from the tip to the pet center. */
export function tailAimError(side: TailSide, tip: { x: number; y: number }, pet: Box) {
  const dx = pet.x + pet.width / 2 - tip.x;
  const dy = pet.y + pet.height / 2 - tip.y;
  const aim = Math.atan2(dy, dx);
  const expected = { top: -Math.PI / 2, bottom: Math.PI / 2, left: Math.PI, right: 0 }[side];
  let delta = aim - expected;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) * (180 / Math.PI);
}

/**
 * Extra space under a bottom-anchored bubble so its bottom is 12px above
 * every hero CTA, plus a max-height that keeps the top below the header.
 * `raiseNow` is the lift already applied.
 */
export function bubbleClearance(
  bubble: Box,
  ctas: Box[],
  headerBottom: number,
  raiseNow = 0,
) {
  const bottom = bubble.y + bubble.height + raiseNow;
  // Resting CTA positions, not the bubble's current top: the lift itself moves
  // the bubble up into buttons that sat above its unraised box.
  const pool = ctas.filter((cta) => cta.width > 0 && cta.height > 0);
  const capFor = (edge: number) => Math.max(88, Math.floor(edge - headerBottom - 8));
  if (!pool.length) return { raise: 0, cap: capFor(bottom) };
  const limit = Math.min(...pool.map((cta) => cta.y)) - CTA_GAP;
  const raise = Math.max(0, Math.ceil(bottom - limit));
  return { raise, cap: capFor(bottom - raise) };
}

export function scrollGesture(
  previous: {
    y: number;
    at: number;
    distance: number;
    hopped: boolean;
    lastHop: number;
  },
  y: number,
  now: number,
  eligible: boolean,
  cooldown = 6000,
) {
  const fresh = now - previous.at > 220;
  const delta = y - previous.y;
  const distance = fresh
    ? delta
    : previous.distance + (Math.abs(delta) > 2 ? delta : 0);
  const hop =
    eligible &&
    !(fresh ? false : previous.hopped) &&
    Math.abs(distance) >= 100 &&
    now - previous.lastHop >= cooldown;
  return {
    y,
    at: now,
    distance: eligible ? distance : 0,
    hopped: hop || (!fresh && previous.hopped),
    lastHop: hop ? now : previous.lastHop,
    hop,
  };
}

export type DockSide = "left" | "right";
export type DockEdge = "top" | "bottom";

/**
 * Move a corner-fixed element onto the visual viewport while pinch-zoomed.
 * Scale 1 returns null: callers must not apply any offset, so the resting
 * layout viewport position stays exactly as authored.
 *
 * Translation is the gap between the anchored layout corner and the same
 * corner of the visual viewport. Counter-scale keeps his on-screen size.
 */
export function visualViewportAnchor(input: {
  scale: number;
  offsetLeft: number;
  offsetTop: number;
  width: number;
  height: number;
  layoutWidth: number;
  layoutHeight: number;
  side: DockSide;
  edge: DockEdge;
}): { x: number; y: number; scale: number; origin: string } | null {
  if (!(input.scale > 1)) return null;
  return {
    x:
      input.side === "left"
        ? input.offsetLeft
        : input.offsetLeft + input.width - input.layoutWidth,
    y:
      input.edge === "top"
        ? input.offsetTop
        : input.offsetTop + input.height - input.layoutHeight,
    scale: 1 / input.scale,
    origin: `${input.side} ${input.edge}`,
  };
}
