"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Caveat } from "next/font/google";
import * as THREE from "three";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { SiteHeaderRow } from "@/components/mode/SiteHeaderRow";
import { LoadingScreen } from "./LoadingScreen";
import { RoomAudio } from "./RoomAudio";
import { DeskWelcome } from "./DeskWelcome";
import { hasPanelPerspective, insetAffinePanel } from "./deskProjection";
import dynamic from "next/dynamic";
import { createQualityGovernor, gpuTier, type Quality } from "./quality";
import { Room, type Fonts } from "./Room";
import { alignScreenAperture, rectQuad, ScreenAperture, ScreenDepthInput, transformedQuad } from "./ScreenDepth";
import type { Game } from "./games";
import { LAMPS } from "./layout";
import { initialTravel, roomTravel } from "./room-travel";
import { RoomGlass, RoomGlassFollow } from "./RoomGlass";
import { RoomAttentionSweep } from "./RoomAttentionSweep";
import { FOV, OVERVIEW_MAX_ZOOM, OVERVIEW_WIDEST_ZOOM, STATIONS, STATION_LABEL, cabinetGutterLayout, computerPanelRect, computerPortrait, embedChromeRect, surfaceFor, cycleStation, dockSegment, dockSlideCancelled, dragPitch, dragYaw, fitGameFrame, overviewPitchBounds, overviewYawLimit, panelRect, pinchZoom, poseFor, whiteboardToWorld, WHITEBOARD_MARKER_DEPTH, WHITEBOARD_MARKER_Y, type StationId } from "./stations";
import { BOARD_ERASER_X, BOARD_MARKERS } from "./whiteboardContent";
import { WHEEL_MIN, wheelPx, wheelStep, type WheelSum } from "./wheel";
import { createMapper, IDLE, parseBridgeMessage } from "./arcadeInput";
import { pickerControls } from "./arcadePicker";
import { ArcadePlayControls } from "./ArcadePlayControls";
import { coinDoorEnabled, CoinPile } from "./CoinDoor";
import { CoinControls } from "./CoinControls";
import { createCabinetSender } from "./cabinetSender";
import type { ArcadeInput } from "./arcadeInput";
import { createArcadeLifecycle, supportsOffscreenLifecycle } from "./arcadeLifecycle";
import { cancelPointerClaim, pointerClaimed, suppressClick, useRoom, useRoomChanged } from "./roomStore";
import { frameUrl, roomCabinetActions, roomCabinetWireButtons, roomPlayerUrl } from "@/content/room-embed";

const hand = Caveat({ subsets: ["latin"], weight: ["500", "700"], display: "swap" });

// Station panels load on their own (and are warmed once the room is up): the first frame
// of the room does not wait for the GitHub snapshot, the career copy or the players.
const loadPanels = () => import("./Panels");
const ArcadePanel = dynamic(() => loadPanels().then((m) => m.ArcadePanel), { ssr: false });
const ComputerPanel = dynamic(() => loadPanels().then((m) => m.ComputerPanel), { ssr: false });
const EmbedPlayer = dynamic(() => loadPanels().then((m) => m.EmbedPlayer), { ssr: false });
const InceptionBrowser = dynamic(() => import("./InceptionBrowser"), { ssr: false });
const InceptionPong = dynamic(() => import("./InceptionPong"), { ssr: false });
const WhiteboardMarker = dynamic(() => import("./WhiteboardMarker").then((m) => m.WhiteboardMarker), { ssr: false });
const RubikOverlay = dynamic(() => import("./RubikOverlay").then((m) => m.RubikOverlay), { ssr: false });

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function initialQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.screen.width, window.screen.height) < 820;
  const fewCores = (navigator.hardwareConcurrency ?? 8) <= 4;
  const lowMemory = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2;
  // A software rasteriser (no GPU) starts at the bottom tier instead of stepping down to it.
  if (gpuTier() === "software") return "minimal";
  return (coarse && small) || fewCores || lowMemory ? "low" : "high";
}

/** Clean-view URL: same page and query, without the mode switch. */
function cleanUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("mode");
  url.hash = "";
  return url.pathname + url.search;
}

async function loadFonts(): Promise<Fonts> {
  const css = getComputedStyle(document.documentElement);
  const fonts = {
    hand: hand.style.fontFamily,
    sans: css.getPropertyValue("--font-sans").trim() || "system-ui, sans-serif",
    mono: css.getPropertyValue("--font-mono").trim() || "monospace",
  };
  // Canvas text needs the faces loaded first; a failed load just falls back.
  await Promise.all(
    [`700 40px ${fonts.hand}`, `500 32px ${fonts.hand}`, `600 26px ${fonts.sans}`, `700 30px ${fonts.mono}`].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
  return fonts;
}

export default function RoomScene({ inception = false }: { inception?: boolean }) {
  const [webgl, setWebgl] = useState<"checking" | "ok" | "none">("checking");
  const [fonts, setFonts] = useState<Fonts | null>(null);
  useEffect(() => {
    if (!webglAvailable()) return setWebgl("none");
    setWebgl("ok");
    let live = true;
    void loadFonts().then((f) => live && setFonts(f));
    return () => {
      live = false;
    };
  }, []);
  if (webgl === "none")
    return (
      <Fallback
        title="The 3D room needs WebGL"
        body="This browser or device has WebGL turned off or unavailable, so the room can't be drawn. The full portfolio is in the clean view."
      />
    );
  if (webgl === "checking" || !fonts) return <LoadingScreen />;
  return <RoomExperience fonts={fonts} inception={inception} />;
}

function Fallback({ title, body, onRetry }: { title: string; body: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="fixed inset-0 z-40 grid place-items-center bg-[#0b0908] p-6 text-white" data-room-fallback>
      <div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl backdrop-blur">
        <h1 className="font-display text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-white/75">{body}</p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {onRetry && (
            <button type="button" onClick={onRetry} className="min-h-11 rounded-xl bg-white px-5 font-semibold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              Retry
            </button>
          )}
          <a href={cleanUrl()} className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-5 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            Clean view
          </a>
        </div>
      </div>
    </div>
  );
}

class SceneBoundary extends Component<{ onRetry: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Room scene failed", error);
  }
  render() {
    if (this.state.failed)
      return (
        <Fallback
          title="The room hit a snag"
          body="Something went wrong while drawing the 3D room. You can try again, or read everything in the clean view."
          onRetry={() => {
            this.setState({ failed: false });
            this.props.onRetry();
          }}
        />
      );
    return this.props.children;
  }
}

/** Overview-only camera targets; zoom 1 is the authored view. */
type Pan = { yaw: number; pitch: number; zoom: number; active: boolean };

type RigProps = {
  lower: boolean;
  station: StationId | null;
  scrubStation: StationId | null;
  generation: number;
  reduced: boolean;
  pan: React.RefObject<Pan>;
  onArrive: (generation: number) => void;
};

const UP = new THREE.Vector3(0, 1, 0);
const look = new THREE.Vector3();
const panRight = new THREE.Vector3();
const magicLook = new THREE.Vector3();

/** Flies (or, with reduced motion, cuts) the camera to the station's framing. */
function CameraRig({ lower, station, scrubStation, generation, reduced, pan, onArrive }: RigProps) {
  const camera = useThree((s) => s.camera as THREE.PerspectiveCamera);
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const goal = useMemo(() => {
    const p = poseFor(station, size.width, size.height, FOV, lower);
    const position = new THREE.Vector3(...p.position);
    const target = new THREE.Vector3(...p.target);
    if (scrubStation && scrubStation !== station) {
      const preview = poseFor(scrubStation, size.width, size.height);
      // A glance before release, not the panel's close-up or a change to committed navigation.
      position.lerp(new THREE.Vector3(...preview.position), 0.68);
      target.set(...preview.target);
      target.y += 0.18; // include the pendant above the station while previewing
    }
    return { position, target };
  }, [station, lower, scrubStation, size.width, size.height]);
  const state = useRef<{ base: THREE.Vector3; look: THREE.Vector3; yaw: number; pitch: number; zoom: number; reported: number } | null>(null);
  const magic = useRef({ wasActive: false, eligible: false, weight: 0, target: new THREE.Vector3() });
  const previousStation = useRef(station);
  const previousGeneration = useRef(generation);
  const reveal = useRef({ wasActive: false, age: 0, eligible: false, weight: 0, target: new THREE.Vector3() });
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    const interrupt = () => { reveal.current.eligible = false; magic.current.eligible = false; };
    canvas.addEventListener("pointerdown", interrupt, true);
    return () => canvas.removeEventListener("pointerdown", interrupt, true);
  }, [canvas]);
  const parallax = useRef(new THREE.Vector2());
  const ambientTime = useRef(0);
  const limits = useRef({ width: 0, height: 0, zoom: 0, yaw: 0, pitch: [0, 0] as [number, number] });
  useFrame(({ pointer, scene }, delta) => {
    const s = (state.current ??= { base: goal.position.clone(), look: goal.target.clone(), yaw: 0, pitch: 0, zoom: station ? 1 : pan.current.zoom, reported: -1 });
    // A repeat Overview request recenters immediately, without resetting room state.
    // A normal station exit keeps the existing camera flight.
    const recenter = !station && previousStation.current === null && previousGeneration.current !== generation;
    previousGeneration.current = generation;
    if (recenter) {
      pan.current.yaw = 0;
      pan.current.pitch = 0;
      pan.current.zoom = OVERVIEW_WIDEST_ZOOM;
      pan.current.active = false;
      s.base.copy(goal.position);
      s.look.copy(goal.target);
      s.yaw = 0;
      s.pitch = 0;
      s.zoom = OVERVIEW_WIDEST_ZOOM;
      parallax.current.set(0, 0);
      ambientTime.current = 0;
    }
    // Holds still while a prop or lamp is dragged, so the drag plane does not slide.
    if (!recenter && !useRoom.getState().dragging && !pan.current.active) {
      parallax.current.lerp(pointer, 1 - Math.exp(-Math.min(delta, 1) * 6));
      ambientTime.current += Math.min(delta, 1);
    }
    // Wall-clock damping: a slow GPU (few frames per second) still arrives in about a second and a half.
    const dt = Math.min(delta, 1);
    const k = reduced ? 1 : 1 - Math.exp(-dt * (scrubStation ? 9 : 3.4));
    s.base.lerp(goal.position, k);
    s.look.lerp(goal.target, k);
    // A station faces its surface; a rotation or resize keeps the overview's turn inside the room.
    const p = pan.current;
    if (previousStation.current !== station) {
      if (!station) {
        p.yaw = 0;
        p.pitch = 0;
        p.zoom = OVERVIEW_WIDEST_ZOOM;
      }
      previousStation.current = station;
    }
    const limit = limits.current;
    if (limit.width !== size.width || limit.height !== size.height || limit.zoom !== p.zoom) {
      limit.width = size.width;
      limit.height = size.height;
      limit.zoom = p.zoom;
      limit.yaw = overviewYawLimit(size.width, size.height, FOV, p.zoom);
      limit.pitch = overviewPitchBounds(size.width, size.height, FOV, p.zoom);
    }
    p.yaw = station ? 0 : Math.min(limit.yaw, Math.max(-limit.yaw, p.yaw));
    p.pitch = station ? 0 : Math.min(limit.pitch[1], Math.max(limit.pitch[0], p.pitch));
    const yaw = scrubStation ? 0 : p.yaw;
    const pitch = scrubStation ? 0 : p.pitch;
    const zoom = station || scrubStation ? 1 : p.zoom;
    const aim = reduced ? 1 : 1 - Math.exp(-dt * (p.active || scrubStation ? 14 : 3.4));
    // A held prop uses the camera plane from pickup; do not shift that plane.
    if (!useRoom.getState().dragging || station || scrubStation || recenter) {
      s.yaw += (yaw - s.yaw) * aim;
      s.pitch += (pitch - s.pitch) * aim;
    }
    // Holding an object locks the view against its drag plane, even if the zoom was settling.
    if (!useRoom.getState().dragging) s.zoom += (zoom - s.zoom) * aim;
    const near = s.base.distanceToSquared(goal.position) < 1e-4 && s.look.distanceToSquared(goal.target) < 1e-4 &&
      Math.abs(s.yaw - yaw) < 1e-3 && Math.abs(s.pitch - pitch) < 1e-3 && Math.abs(s.zoom - zoom) < 1e-3;
    if (near) {
      s.base.copy(goal.position);
      s.look.copy(goal.target);
      s.yaw = yaw;
      s.pitch = pitch;
      s.zoom = zoom;
    }
    camera.position.copy(s.base);
    // Overview only: a slow breathing drift and a little pointer parallax. Never with reduced motion.
    if (!station && !scrubStation && !reduced) {
      const t = ambientTime.current;
      camera.position.x += Math.sin(t * 0.21) * 0.06 + parallax.current.x * 0.18;
      camera.position.y += Math.sin(t * 0.17) * 0.03 + parallax.current.y * 0.08;
    }
    // The pan turns the view about the camera, so the room stays framed from where it stands.
    const party = reveal.current;
    const room = useRoom.getState();
    const disco = room.brokenLamps.length === LAMPS.length;
    if (disco && !party.wasActive) {
      party.age = 0;
      party.eligible = !station && !scrubStation && !reduced && !p.active;
    }
    party.wasActive = disco;
    if (recenter) { party.eligible = false; party.weight = 0; }
    if (!disco || station || scrubStation || reduced || p.active || room.dragging) party.eligible = false;
    if (party.eligible) {
      party.age += dt;
      if (party.age >= 3.1) {
        party.eligible = false;
        p.yaw = 0;
        p.pitch = 0;
        p.zoom = OVERVIEW_WIDEST_ZOOM;
      }
    }
    const ball = party.eligible ? scene.getObjectByName("disco-ball") : undefined;
    if (ball) ball.getWorldPosition(party.target);
    const desired = ball ? 1 : 0;
    // Keep this separate from the station pose: an interrupted reveal must not delay controls.
    party.weight = reduced ? 0 : THREE.MathUtils.lerp(party.weight, desired, 1 - Math.exp(-dt * 4.2));
    if (Math.abs(desired - party.weight) < 1e-3) party.weight = desired;
    // The magic camera follows the visible cube gently, after release (never while holding a prop).
    const focus = magic.current;
    if (room.rubikMagic && !focus.wasActive) focus.eligible = !station && !scrubStation && !reduced;
    focus.wasActive = room.rubikMagic;
    if (!room.rubikMagic || station || scrubStation || reduced || p.active || recenter) focus.eligible = false;
    const focusedCube = focus.eligible && !room.dragging ? scene.getObjectByName("cube") : undefined;
    if (focusedCube) focusedCube.getWorldPosition(focus.target);
    const focusGoal = focusedCube ? 1 : 0;
    focus.weight = reduced || recenter || room.dragging || station || scrubStation ? 0 : THREE.MathUtils.lerp(focus.weight, focusGoal, 1 - Math.exp(-dt * 5));
    if (Math.abs(focusGoal - focus.weight) < 1e-3) focus.weight = focusGoal;
    const effectiveZoom = Math.min(OVERVIEW_MAX_ZOOM, s.zoom + 0.18 * focus.weight);
    if (camera.zoom !== effectiveZoom) {
      camera.zoom = effectiveZoom;
      camera.updateProjectionMatrix();
    }
    look.copy(s.look).lerp(party.target, party.weight).sub(camera.position).applyAxisAngle(UP, s.yaw * (1 - party.weight));
    panRight.crossVectors(look, UP).normalize();
    look.applyAxisAngle(panRight, s.pitch * (1 - party.weight));
    if (focus.weight > 0) {
      magicLook.copy(focus.target).sub(camera.position).setLength(look.length());
      look.lerp(magicLook, 0.28 * focus.weight);
    }
    camera.lookAt(look.add(camera.position));
    if (!near || party.weight !== desired || focus.weight !== focusGoal) invalidate(); // also settle a cancelled preview in demand mode with a game open
    if (near && !scrubStation && s.reported !== generation) {
      s.reported = generation;
      onArrive(generation);
    }
  });
  return null;
}

const corner = new THREE.Vector3();
/** Pins the open panel to the station surface's on-screen rectangle. */
function PanelTracker({ station, panel, picker = false, playControls = false, embedded = false, modeControl }: { station: StationId | null; panel: React.RefObject<HTMLDivElement | null>; picker?: boolean; playControls?: boolean; embedded?: boolean; modeControl?: React.RefObject<HTMLDivElement | null> }) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const safeTop = useRef(12);
  const aperture = useRef<THREE.Mesh>(null);
  useLayoutEffect(() => {
    safeTop.current = station === "computer" && size.height < 500 && size.width > size.height ? 12 : modeControl?.current
      ? Math.max(12, Math.ceil(modeControl.current.getBoundingClientRect().bottom) + 2)
      : station === "arcade" && size.height < 500 && size.width > size.height ? 4 : 12;
    // Live embeds render on demand. Reproject after committed size/layout, not during the prior render.
    if (embedded) invalidate();
  }, [size.width, size.height, embedded, modeControl, station, invalidate, playControls]);
  useLayoutEffect(() => {
    const element = panel.current;
    element?.style.removeProperty("--cabinet-play-visible");
    if (!playControls && useRoom.getState().arcadeGutters) useRoom.setState({ arcadeGutters: false });
    return () => {
      element?.style.removeProperty("--cabinet-play-visible");
      if (playControls && useRoom.getState().arcadeGutters) useRoom.setState({ arcadeGutters: false });
    };
  }, [panel, playControls]);
  // The projection still runs at full precision, but do not send the same
  // layout values through CSSOM every rendered frame once the cabinet settles.
  const arcadeStyles = useRef<{ element: HTMLElement; values: Map<string, string> } | null>(null);
  useFrame(({ camera, size }) => {
    const el = panel.current;
    if (!el || !station) {
      arcadeStyles.current = null;
      return;
    }
    if (station !== "arcade") arcadeStyles.current = null;
    const writeArcade = (key: string, value: string) => {
      if (arcadeStyles.current?.element !== el) arcadeStyles.current = { element: el, values: new Map() };
      // The visibility effect above can clear this flag during game swaps.
      // Read the actual property so the next rendered frame can restore it.
      if (key === "--cabinet-play-visible") {
        if (el.style.getPropertyValue(key) !== value) el.style.setProperty(key, value);
        return;
      }
      const { values } = arcadeStyles.current;
      if (values.get(key) === value) return;
      values.set(key, value);
      el.style.setProperty(key, value);
    };
    // Keep non-computer stations on their established projection cadence.
    if (station === "computer" || station === "whiteboard") camera.updateMatrixWorld();
    const s = surfaceFor(station, size.width, size.height);
    const n = new THREE.Vector3(...s.normal);
    const up = new THREE.Vector3(...s.up);
    const right = up.clone().cross(n);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.set(...s.center).addScaledVector(right, (sx * s.w) / 2).addScaledVector(up, (sy * s.h) / 2).project(camera);
      const px = ((corner.x + 1) / 2) * size.width;
      const py = ((1 - corner.y) / 2) * size.height;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    // The whiteboard stays on its actual scene plane, including on narrow phones.
    // A clamped/fitted DOM panel here would detach the controls from the physical board.
    if (station === "whiteboard") {
      el.style.width = `${x1 - x0}px`;
      el.style.height = `${y1 - y0}px`;
      el.style.transform = `translate(${x0}px, ${y0}px)`;
      // Avoid creating horizontal page overflow with the edge grips on narrow phones.
      const edgeReach = (space: number) => `${-Math.max(0, Math.min(14, Math.floor(space) - 1))}px`;
      el.style.setProperty("--board-grip-left", edgeReach(x0));
      el.style.setProperty("--board-grip-right", edgeReach(size.width - x1));
      for (const { ink, x } of [...BOARD_MARKERS, { ink: "eraser", x: BOARD_ERASER_X }]) {
        corner.set(...whiteboardToWorld([x, WHITEBOARD_MARKER_Y, WHITEBOARD_MARKER_DEPTH])).project(camera);
        el.style.setProperty(`--board-marker-${ink}-x`, `${(corner.x + 1) / 2 * size.width - x0}px`);
        el.style.setProperty(`--board-marker-${ink}-y`, `${(1 - corner.y) / 2 * size.height - y0}px`);
      }
      return;
    }
    // Keep it usable on screens where the surface frames very small (tall phones).
    const raw = panelRect(x0, y0, x1, y1, size.width, size.height, station === "arcade");
    const screen = station === "arcade"
      ? fitGameFrame(raw, size.width, size.height)
      : station === "computer"
        ? computerPanelRect(x0, y0, x1, y1, size.width, size.height)
        : raw;
    const gamePanel = station === "arcade";
    const game = gamePanel
      ? embedChromeRect(screen, size.height, safeTop.current, true, size.height < 500 && size.width > size.height)
      : null;
    const r = embedded ? (game ?? embedChromeRect(screen, size.height, safeTop.current, false)) : screen;
    if (game) {
      // Compute both frames even while picking. CSS switches them in the same
      // commit as the iframe, rather than painting it in the old picker shell.
      writeArcade("--arcade-left", `${screen.left}px`);
      writeArcade("--arcade-layout-width", `${screen.width}px`);
      writeArcade("--arcade-game-left", `${game.left}px`);
      writeArcade("--arcade-game-width", `${game.width}px`);
      writeArcade("--arcade-picker-top", `${screen.top}px`);
      writeArcade("--arcade-picker-height", `${screen.height}px`);
      writeArcade("--arcade-game-top", `${game.top}px`);
      writeArcade("--arcade-game-height", `${game.height}px`);
      // The cabinet glass is in front of the recessed CRT and its side trim,
      // but still behind the deck's raised joystick and buttons.
      alignScreenAperture(aperture.current, camera, size, s, rectQuad(embedded ? el.getBoundingClientRect() : screen), embedded && size.height < 500 && size.width > size.height ? 0.085 : 0.06);
    } else if (station === "computer") {
      el.style.width = `${r.width}px`;
      el.style.setProperty("--desk-active-top", `${r.top}px`);
      el.style.transform = `translateX(${r.left}px)`;
      el.style.height = `${r.height}px`;
      el.dataset.deskOrientation = computerPortrait(size.width, size.height) ? "portrait" : "landscape";
    } else {
      el.style.width = `${r.width}px`;
      el.style.transform = `translate(${r.left}px, ${r.top}px)`;
      el.style.height = `${r.height}px`;
    }
    if (picker || playControls) {
      // Native touch targets move with the cabinet hardware, rather than floating in the screen.
      const gutter = playControls ? cabinetGutterLayout(r, size.width, size.height) : null;
      if (useRoom.getState().arcadeGutters !== Boolean(gutter)) useRoom.setState({ arcadeGutters: Boolean(gutter) });
      const placement = gutter ? "side" : "deck";
      if (el.dataset.cabinetPlacement !== placement) el.dataset.cabinetPlacement = placement;
      writeArcade("--cabinet-side-stick", gutter ? `${gutter.stick}px` : "52px");
      writeArcade("--cabinet-side-button", gutter ? `${gutter.button}px` : "44px");
      writeArcade("--cabinet-side-opacity", gutter ? "1" : "0");
      let previousX = 0;
      let minGap = 44;
      for (let i = 0; i < pickerControls.length; i++) {
        corner.set(...pickerControls[i]).project(camera);
        const x = gutter?.points[i][0] ?? ((corner.x + 1) / 2) * size.width - r.left;
        const projectedY = ((1 - corner.y) / 2) * size.height - r.top;
        const y = gutter?.points[i][1] ?? (playControls ? Math.max(projectedY, r.height + (i === 0 ? 27 : 23)) : projectedY);
        if (i > 1) minGap = Math.min(minGap, Math.abs(x - previousX));
        previousX = x;
        writeArcade(`--cabinet-x-${i}`, `${x}px`);
        writeArcade(`--cabinet-y-${i}`, `${y}px`);
      }
      writeArcade("--cabinet-button-size", `${gutter?.button ?? minGap}px`);
      writeArcade(playControls ? "--cabinet-play-visible" : "--cabinet-controls-visible", "visible");
    }
  });
  return station === "arcade" ? <ScreenAperture mesh={aperture} /> : null;
}

/** Fit the existing desk DOM onto the physical monitor in perspective, without remounting it. */
function DeskMonitorTracker({ active, unlocked, visible, panel }: { active: boolean; unlocked: boolean; visible: boolean; panel: React.RefObject<HTMLDivElement | null> }) {
  const viewport = useRef<{ width: number; height: number; portrait: boolean } | null>(null);
  const aperture = useRef<THREE.Mesh>(null);
  const projection = useMemo(() => ({ matrix: new THREE.Matrix4(), a: new THREE.Vector4(), b: new THREE.Vector4(), c: new THREE.Vector4() }), []);
  useFrame(({ camera, size }) => {
    const el = panel.current;
    if (aperture.current) aperture.current.visible = false;
    if (!el) return;
    if (!visible) {
      delete el.dataset.deskPosition;
      return;
    }
    const surface = surfaceFor("computer", size.width, size.height);
    const portrait = computerPortrait(size.width, size.height);
    el.dataset.deskOrientation = portrait ? "portrait" : "landscape";
    if (active) {
      // The preceding PanelTracker has just laid this out; preserve the exact viewport on exit.
      viewport.current = { width: parseFloat(el.style.width), height: parseFloat(el.style.height), portrait };
      el.dataset.deskPosition = "active";
      // Read the active CSS clamp as well as the projection; the dock can shorten the panel.
      const rect = el.getBoundingClientRect();
      if (rect.width && rect.height) alignScreenAperture(aperture.current, camera, size, surface, rectQuad(rect));
      return;
    }
    const { center: [x, y, z], w, h } = surface;
    // Keep the last viewport on exit; if the physical monitor pivots in Overview,
    // reflow the same DOM at the swapped dimensions rather than stretching or remounting it.
    const saved = viewport.current;
    const box = unlocked && saved?.width && saved.height
      ? (saved.portrait === portrait ? saved : { width: saved.height, height: saved.width })
      : { width: 620 * w / Math.max(w, h), height: 620 * h / Math.max(w, h) };
    if (parseFloat(el.style.width) !== box.width) el.style.width = `${box.width}px`;
    if (parseFloat(el.style.height) !== box.height) el.style.height = `${box.height}px`;
    camera.updateMatrixWorld();
    const { matrix, a, b, c } = projection;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    a.set(x - w / 2, y + h / 2, z, 1).applyMatrix4(matrix);
    b.set(x + w / 2, y + h / 2, z, 1).applyMatrix4(matrix);
    c.set(x - w / 2, y - h / 2, z, 1).applyMatrix4(matrix);
    if (Math.min(a.w, b.w, c.w, b.w + c.w - a.w) < 0.05) {
      delete el.dataset.deskPosition;
      return;
    }
    // CSS perspective uses x/w and y/w. Map the corners to homogeneous viewport pixels.
    for (const pt of [a, b, c]) {
      pt.x = (pt.x + pt.w) * size.width / 2;
      pt.y = (pt.w - pt.y) * size.height / 2;
    }
    if (hasPanelPerspective()) {
      b.sub(a).multiplyScalar(1 / (box.width * a.w));
      c.sub(a).multiplyScalar(1 / (box.height * a.w));
      el.style.transform = "matrix3d(" + [b.x,b.y,0,b.w,c.x,c.y,0,c.w,0,0,1,0,a.x/a.w,a.y/a.w,0,1].join(",") + ")";
    } else {
      // A planar quad's last homogeneous corner is B + C − A. Divide each point before
      // constructing the affine fallback; otherwise WebKit lets the rectangle spill out.
      const dw = b.w + c.w - a.w;
      el.style.transform = insetAffinePanel([
        [a.x / a.w, a.y / a.w],
        [b.x / b.w, b.y / b.w],
        [(b.x + c.x - a.x) / dw, (b.y + c.y - a.y) / dw],
        [c.x / c.w, c.y / c.w],
      ], box.width, box.height);
    }
    el.dataset.deskPosition = "preview";
    // Use the same projected shape for WebKit's inset affine fallback as for native perspective.
    alignScreenAperture(aperture.current, camera, size, surface, transformedQuad(el.style.transform, box.width, box.height));
  });
  return <ScreenAperture mesh={aperture} />;
}

/**
 * Compiles every shader before the first frame, on the driver's background threads where the
 * browser supports it (KHR_parallel_shader_compile), instead of stalling that frame on them.
 */
function Precompile({ onDone }: { onDone: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    let live = true;
    // Without the extension there is nothing to gain (and three warns): compile on first use.
    const parallel = gl.extensions.has("KHR_parallel_shader_compile");
    (parallel ? gl.compileAsync(scene, camera) : Promise.resolve())
      .catch(() => undefined) // a failed precompile just compiles on first use, as before
      .then(() => live && onDone());
    return () => {
      live = false;
    };
  }, [gl, scene, camera, onDone]);
  return null;
}

function QualityGovernor({ quality, onChange, paused }: { quality: Quality; onChange: (q: Quality) => void; paused: boolean }) {
  const gov = useMemo(() => createQualityGovernor(quality), [quality]);
  useEffect(() => {
    if (paused) gov.pause();
  }, [paused, gov]);
  useFrame((_, delta) => {
    if (paused) return;
    const next = gov.frame(delta);
    if (next) onChange(next);
  });
  return null;
}

function RoomExperience({ fonts, inception }: { fonts: Fonts; inception: boolean }) {
  const reduced = useReducedMotion();
  const [quality, setQuality] = useState<Quality>(() => initialQuality());
  // WebKit can blank an already-rendered WebGL canvas when a quality change
  // resizes its preserved drawing buffer. Keep its initial DPR; the governor
  // still lowers scene detail, and orientation can still resize the canvas.
  const [fixedBufferQuality] = useState(() =>
    /Apple/i.test(navigator.vendor) || /iPhone|iPad|iPod/i.test(navigator.userAgent) ? quality : null,
  );
  const bufferQuality = fixedBufferQuality ?? quality;
  const [travel, moveRoom] = useReducer(roomTravel, initialTravel);
  const station = travel.target;
  const open = travel.open;
  const lower = travel.target === "arcade" && !!travel.lower;
  const cabinetBottom = useRef<HTMLButtonElement>(null);
  const coinTarget = useRef<HTMLButtonElement>(null);
  const moveCabinet = useCallback((lower: boolean) => moveRoom({ type: "cabinet", lower }), []);
  const settled = travel.phase === "overview" || travel.phase === "station";
  const [arcadeGame, setArcadeGame] = useState<Game | null>(null);
  const arcadeLifecycle = useRef<ReturnType<typeof createArcadeLifecycle> | null>(null);
  const cabinetSender = useRef<ReturnType<typeof createCabinetSender> | null>(null);
  const localCabinet = useRef<ArcadeInput>(IDLE);
  const [cabinetReady, setCabinetReady] = useState(false);
  const [arcadeSuspended, setArcadeSuspended] = useState(false);
  const pendingArcadeExit = useRef<object | null>(null);
  const stopArcade = useCallback(() => {
    pendingArcadeExit.current = null;
    localCabinet.current = IDLE;
    useRoom.getState().setArcade(IDLE);
    cabinetSender.current?.dispose();
    cabinetSender.current = null;
    setCabinetReady(false);
    arcadeLifecycle.current?.dispose();
    arcadeLifecycle.current = null;
    setArcadeSuspended(false);
    setArcadeGame(null);
  }, []);
  const [deskProject, setDeskProject] = useState<Game | null>(null);
  const [inceptionOpen, setInceptionOpen] = useState(false);
  const [pongOpen, setPongOpen] = useState(false);
  const closeInception = useCallback(() => {
    setInceptionOpen(false);
    requestAnimationFrame(() => deskPanel.current?.querySelector<HTMLButtonElement>("[data-inception-launch]")?.focus());
  }, []);
  const [deskUnlocked, setDeskUnlocked] = useState(false);
  const game = open ? (station === "arcade" ? arcadeGame : station === "computer" ? deskProject : null) : null;
  const closeGame = useCallback(() => {
    if (station === "arcade") stopArcade();
    else if (station === "computer") setDeskProject(null);
  }, [station, stopArcade]);
  const [hovered, setHovered] = useState<StationId | null>(null);
  const [ready, setReady] = useState(false);
  const [compiled, setCompiled] = useState(false);
  // Ready once the precompiled scene has drawn its first frame.
  const onCompiled = useCallback(() => {
    setCompiled(true);
    requestAnimationFrame(() => setReady(true)); // after the frame that draws the room
  }, []);
  const [lost, setLost] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const roomRoot = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const deskPanel = useRef<HTMLDivElement>(null);
  const modeControl = useRef<HTMLDivElement>(null);
  const arcadePanel = useRef<HTMLDivElement>(null);
  const wheelScene = useRef<{ canvas: HTMLCanvasElement; pick: (x: number, y: number) => StationId | null } | null>(null);
  const dock = useRef<Partial<Record<StationId | "overview", HTMLButtonElement | null>>>({});
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const changed = useRoomChanged();
  const resetRoom = useRoom((s) => s.reset);
  const rubikOpen = useRoom((s) => s.rubikOpen);
  const rubikMoves = useRoom((s) => s.rubikMoves);
  const rubikMagic = useRoom((s) => s.rubikMagic);
  const rubikCelebration = useRoom((s) => s.rubikCelebration);
  const closeRubik = useRoom((s) => s.closeRubik);
  const turnRubik = useRoom((s) => s.turnRubik);
  useEffect(() => () => { useRoom.getState().closeRubik(); useRoom.getState().cancelRubikMagic(); }, []);
  useEffect(() => { if (station !== null) { closeRubik(); useRoom.getState().cancelRubikMagic(); } }, [station,closeRubik]);
  const setArcade = useRoom((s) => s.setArcade);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Scope camera arrivals to the navigation that requested them.
  const stationRef = useRef(station);
  stationRef.current = station;
  const go = useCallback((s: StationId | null, opened: boolean) => {
    const commit = () => {
      if (s !== "computer" || !opened) setInceptionOpen(false);
      if (s === "whiteboard" || !opened) setPongOpen(false);
      moveRoom({ type: "go", target: s, open: opened });
    };
    if (pendingArcadeExit.current) {
      // A newer navigation wins. Drop the old frame rather than leave a late pause running.
      stopArcade();
      commit();
      return;
    }
    if (s === "arcade" || stationRef.current !== "arcade") { commit(); return; }
    const lifecycle = arcadeLifecycle.current;
    if (!lifecycle?.canSuspend()) { stopArcade(); commit(); return; }
    const navigation = {};
    pendingArcadeExit.current = navigation;
    // Keep the game visible until pause + mute is confirmed; on failure unload it before leaving.
    void lifecycle.setSuspended(true).then((ok) => {
      if (pendingArcadeExit.current !== navigation) return;
      pendingArcadeExit.current = null;
      if (ok && arcadeLifecycle.current === lifecycle) setArcadeSuspended(true);
      else stopArcade();
      commit();
    });
  }, [stopArcade]);
  const arrive = useCallback((generation: number) => moveRoom({ type: "arrive", generation }), []);

  /** Focus or arrows: fly there without opening (an already-open station stays open). */
  const preview = useCallback((s: StationId) => s !== stationRef.current && go(s, false), [go]);

  const openStation = useCallback(
    (s: StationId) => {
      if (useRoom.getState().rubikOpen) return;
      if (s === "computer" && !inception) setDeskUnlocked(true);
      if (inception && (s === "computer" || s === "arcade")) setPongOpen(true);
      go(s, true);
      trackEvent("room_station", { station: s });
    },
    [go, inception],
  );

  const overview = useCallback(() => {
    go(null, false);
    setHovered(null);
    dock.current.overview?.focus();
  }, [go]);

  // Station rail: a press shows the lens under the finger, a slide moves it, the release opens
  // that one station (once). The finger is tracked off the rail too: left/right keeps choosing,
  // and only a release in the top half of the screen calls the slide off.
  // Keyboard and assistive clicks go through the buttons' onClick.
  const lens = useRef<HTMLSpanElement>(null);
  const slidePointer = useRef<number | null>(null);
  const railReleased = useRef(-Infinity);
  const lastSlide = useRef({ x: 0, t: 0, relax: 0 });
  const [slide, setSlide] = useState<number | null>(null);
  const [slideOff, setSlideOff] = useState(false);
  // The lens rests on the current station; back at the overview it fades out where it was.
  const [lensAt, setLensAt] = useState(0);
  if (station && STATIONS.indexOf(station) !== lensAt) setLensAt(STATIONS.indexOf(station));
  const railAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = r.width / STATIONS.length;
    const pointerX = e.clientX - r.left;
    const x = Math.min(r.width - w, Math.max(0, pointerX - w / 2));
    const style = lens.current?.style;
    // Move the lens and its reflection without updating React for every pixel.
    style?.setProperty("--x", x + "px");
    style?.setProperty("--rim-origin", x < w * 0.04 ? "left" : x > r.width - w * 1.04 ? "right" : "center");
    style?.setProperty("--glint-x", Math.max(-36, Math.min(36, ((pointerX - x) / w - 0.5) * 70)) + "%");
    style?.setProperty("--glint-y", Math.max(-12, Math.min(12, ((e.clientY - r.top) / r.height - 0.5) * 24)) + "%");
    if (slidePointer.current !== e.pointerId) return;
    // Liquid stretch: the faster the lens travels, the longer and flatter it gets; it settles once the finger rests.
    const last = lastSlide.current;
    const now = e.timeStamp;
    const speed = now > last.t ? Math.abs(e.clientX - last.x) / (now - last.t) : 0;
    lastSlide.current = { x: e.clientX, t: now, relax: last.relax };
    style?.setProperty("--stretch", String(Math.min(1.2, 1 + speed * 0.08)));
    window.clearTimeout(last.relax);
    lastSlide.current.relax = window.setTimeout(() => style?.setProperty("--stretch", "1"), 90);
    const i = dockSegment(e.clientX, r.left, r.width);
    const off = dockSlideCancelled(e.clientY, window.innerHeight);
    setSlide(i);
    setSlideOff(off);
    setHovered(off ? null : STATIONS[i]);
    return i;
  };
  const endSlide = useCallback(() => {
    slidePointer.current = null;
    railReleased.current = performance.now();
    window.clearTimeout(lastSlide.current.relax);
    lens.current?.style.setProperty("--stretch", "1");
    setSlide(null);
    setSlideOff(false);
    setHovered(null);
  }, []);
  const railEvents = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (slidePointer.current !== null || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      slidePointer.current = e.pointerId;
      lastSlide.current = { x: e.clientX, t: e.timeStamp, relax: 0 };
      e.currentTarget.setPointerCapture(e.pointerId); // the slide keeps going across segments and off the rail
      railAt(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (slidePointer.current === e.pointerId || (slidePointer.current === null && e.pointerType === "mouse")) railAt(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      railReleased.current = performance.now(); // also after an Esc: its trailing click is not a tap
      if (slidePointer.current !== e.pointerId) return;
      const r = e.currentTarget.getBoundingClientRect();
      endSlide();
      // Released in the top half of the screen: the slide is called off. Anywhere lower opens the station under x.
      if (!dockSlideCancelled(e.clientY, window.innerHeight)) openStation(STATIONS[dockSegment(e.clientX, r.left, r.width)]);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => slidePointer.current === e.pointerId && endSlide(),
    onLostPointerCapture: (e: React.PointerEvent<HTMLDivElement>) => slidePointer.current === e.pointerId && endSlide(),
  };
  useEffect(() => {
    if (slide === null) return;
    // Esc calls off a slide in progress (and only that: the room does not also step back).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || slidePointer.current === null) return;
      e.preventDefault();
      e.stopPropagation();
      endSlide();
    };
    const secondFinger = (e: PointerEvent) => {
      if (e.pointerType === "touch" && slidePointer.current !== null && slidePointer.current !== e.pointerId) endSlide();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", secondFinger, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", secondFinger, true);
    };
  }, [slide, endSlide]);

  const lastWheelActivity = useRef(-Infinity);
  useEffect(() => {
    const root = roomRoot.current;
    if (!root || touch || !ready || lost) return;
    let wheel: WheelSum = { sum: 0, at: -Infinity };
    let zoomBurst = { at: -Infinity, direction: 0 };
    function zoomOverview(delta: number, now: number, event: WheelEvent) {
      // Use the same optical range as touch pinch; wheel up zooms toward the room.
      pan.current.zoom = pinchZoom(pan.current.zoom, 1, Math.exp(-Math.max(-600, Math.min(600, delta)) * 0.0025));
      zoomBurst = { at: now, direction: Math.sign(delta) };
      event.preventDefault();
    }
    const onWheel = (event: WheelEvent) => {
      // Panels, native browser zoom, dock controls and nested frames retain scrolling.
      if (event.ctrlKey || event.metaKey || (event.deltaX === 0 && event.deltaY === 0)) return;
      const now = performance.now();
      // Momentum can cross from the scene onto a panel or switch axes.
      if (now - lastWheelActivity.current < 400) {
        lastWheelActivity.current = now;
        return;
      }
      const renderer = wheelScene.current;
      const state = useRoom.getState();
      if (!renderer || event.target !== renderer.canvas || event.defaultPrevented || document.fullscreenElement ||
        state.dragging || state.boardDrawing || state.rubikOpen) return;
      const inOverview = stationRef.current === null;
      const forceZoom = inOverview && event.shiftKey;
      if (!forceZoom && Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const delta = wheelPx(forceZoom ? event.deltaY || event.deltaX : event.deltaY, event.deltaMode, innerHeight);
      // Lock continuous overview zoom to its gesture, even when shifting geometry
      // brings a station under the cursor. A new gesture can enter it normally.
      if (inOverview && (forceZoom || (now - zoomBurst.at < 200 && Math.sign(delta) === zoomBurst.direction))) {
        wheel = { sum: 0, at: now };
        zoomOverview(delta, now, event);
        return;
      }
      wheel = wheelStep(wheel, delta, now);
      if (Math.abs(wheel.sum) < WHEEL_MIN) return;
      const amount = wheel.sum;
      wheel = { sum: 0, at: now };
      if (inOverview) {
        const target = amount < 0 ? renderer.pick(event.clientX, event.clientY) : null;
        if (!target) {
          zoomOverview(amount, now, event);
          return;
        }
        lastWheelActivity.current = now;
        zoomBurst = { at: -Infinity, direction: 0 };
        event.preventDefault();
        openStation(target);
      } else if (amount > 0) {
        lastWheelActivity.current = now;
        event.preventDefault();
        overview();
      }
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [touch, ready, lost, openStation, overview]);

  // Drag empty room space to pan; touch pinch or desktop wheel change optical zoom.
  const pan = useRef<Pan>({ yaw: 0, pitch: 0, zoom: OVERVIEW_WIDEST_ZOOM, active: false });
  useEffect(() => {
    const root = roomRoot.current;
    if (!root || !ready || lost) return;
    type Finger = { id: number; x: number; y: number };
    const fingers = new Map<number, Finger>();
    let drag: (Finger & { yaw: number; pitch: number; on: boolean }) | null = null;
    let pinch: { pair: [Finger, Finger]; distance: number; zoom: number } | null = null;
    let pinched = false;
    let interrupted: number | null = null;
    const stopDrag = () => {
      if (drag?.on) {
        interrupted = drag.id;
        suppressClick();
      }
      drag = null;
      pan.current.active = false;
    };
    const stop = () => {
      stopDrag();
      fingers.clear();
      pinch = null;
      pinched = false;
    };
    const separation = ([first, second]: [Finger, Finger]) => Math.hypot(first.x - second.x, first.y - second.y);
    // Capture the second finger before it could interact with a prop. The first finger's
    // handler may have claimed a prop tap, which we cancel before it becomes a pinch.
    const secondDown = (e: PointerEvent) => {
      const canvas = wheelScene.current?.canvas;
      if (!canvas || e.target !== canvas || e.pointerType !== "touch" || !fingers.size ||
        stationRef.current !== null || useRoom.getState().dragging) return;
      e.stopPropagation();
      const finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
      fingers.set(e.pointerId, finger);
      if (pinched || fingers.size !== 2) return;
      const [first, second] = [...fingers.values()];
      cancelPointerClaim(first.id);
      stopDrag();
      const pair: [Finger, Finger] = [first, second];
      pinch = { pair, distance: Math.max(12, separation(pair)), zoom: pan.current.zoom };
      pinched = pan.current.active = true;
      canvas.setPointerCapture(first.id);
      canvas.setPointerCapture(second.id);
      setHovered(null);
    };
    // Bubble: touchable meshes have already had the chance to claim this pointer.
    const down = (e: PointerEvent) => {
      const canvas = wheelScene.current?.canvas;
      if (!canvas || e.target !== canvas || !e.isPrimary || stationRef.current !== null ||
        (e.pointerType !== "touch" && (e.pointerType !== "mouse" || e.button !== 0))) return;
      const finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (e.pointerType === "touch") fingers.set(e.pointerId, finger);
      const [minPitch, maxPitch] = overviewPitchBounds(canvas.clientWidth, canvas.clientHeight, FOV, pan.current.zoom);
      if (!pointerClaimed(e.pointerId) && (overviewYawLimit(canvas.clientWidth, canvas.clientHeight, FOV, pan.current.zoom) > 0 || minPitch < maxPitch)) {
        drag = { ...finger, yaw: pan.current.yaw, pitch: pan.current.pitch, on: false };
      }
    };
    // A pinched finger never starts a pan when the other lifts; both must leave first.
    const move = (e: PointerEvent) => {
      const canvas = wheelScene.current?.canvas;
      const finger = fingers.get(e.pointerId);
      if (!canvas || (!finger && drag?.id !== e.pointerId)) return;
      if (stationRef.current !== null || useRoom.getState().rubikOpen) return stop();
      if (finger) { finger.x = e.clientX; finger.y = e.clientY; }
      if (pinched) {
        e.stopPropagation();
        if (pinch) pan.current.zoom = pinchZoom(pinch.zoom, pinch.distance, separation(pinch.pair));
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) < 10) return; // a tap still taps
        if (pan.current.zoom <= 1 && Math.abs(dx) < Math.abs(dy) * 1.2) return stopDrag(); // vertical only when zoomed in
        drag.on = pan.current.active = true;
        canvas.setPointerCapture(e.pointerId);
        drag.x = e.clientX; // start from here: no jump by the slop
        drag.y = e.clientY;
        setHovered(null);
      }
      e.stopPropagation();
      pan.current.yaw = dragYaw(drag.yaw, e.clientX - drag.x, canvas.clientWidth, canvas.clientHeight, FOV, pan.current.zoom);
      pan.current.pitch = dragPitch(drag.pitch, e.clientY - drag.y, canvas.clientWidth, canvas.clientHeight, FOV, pan.current.zoom);
    };
    const up = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) stopDrag();
      if (interrupted === e.pointerId) {
        suppressClick();
        if (e.type !== "lostpointercapture") interrupted = null;
      }
      if (fingers.delete(e.pointerId) && pinched) {
        suppressClick();
        if (pinch?.pair.some(({ id }) => id === e.pointerId)) pinch = null;
        if (!fingers.size) pinched = pan.current.active = false;
      }
    };
    root.addEventListener("pointerdown", secondDown, true);
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    root.addEventListener("lostpointercapture", up);
    window.addEventListener("resize", stop);
    window.addEventListener("blur", stop);
    return () => {
      root.removeEventListener("pointerdown", secondDown, true);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      root.removeEventListener("lostpointercapture", up);
      window.removeEventListener("resize", stop);
      window.removeEventListener("blur", stop);
      stop();
    };
  }, [ready, lost, travel.generation]);

  // Keyboard: arrows cycle, Enter opens, Esc steps back (game -> station -> overview).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || useRoom.getState().rubikOpen) return;
      const target = e.target instanceof Element ? e.target : null;
      const inPanel = !!target?.closest("[data-room-panel]");
      if (e.key === "Escape") {
        if (document.fullscreenElement) return; // the browser leaves fullscreen first
        if (inception && !pongOpen && !station) return;
        e.preventDefault();
        if (pongOpen) overview();
        else if (inceptionOpen) closeInception();
        else if (lower) moveCabinet(false);
        else if (game) closeGame();
        else if (station) overview();
        return;
      }
      if (inPanel || game) return;
      if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        const next = cycleStation(station, e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1);
        dock.current[next]?.focus(); // focus previews the station
        preview(next);
        return;
      }
      if (e.key === "Enter" && station && !open && !target?.closest("button, a")) {
        e.preventDefault();
        openStation(station);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, station, open, overview, preview, openStation, closeGame, lower, moveCabinet, inception, inceptionOpen, pongOpen, closeInception]);

  // Opening a station (or a game) moves focus into its panel once the camera arrives.
  const showPanel = open && station !== null && settled;
  const deskActive = showPanel && station === "computer";
  const arcadeActive = !inception && showPanel && station === "arcade" && !lower;
  const cabinetActions = arcadeGame && cabinetReady ? roomCabinetActions(arcadeGame.url) : undefined;
  const bindArcade = useCallback((frame: HTMLIFrameElement) => {
    // A paused iframe navigating off-screen no longer has its trusted pause state.
    if (stationRef.current !== "arcade") { stopArcade(); return; }
    cabinetSender.current?.dispose();
    cabinetSender.current = null;
    setCabinetReady(false);
    const target = frame.contentWindow;
    if (!target) { stopArcade(); return; }
    if (arcadeGame && roomCabinetActions(arcadeGame.url, frame.src) && frame.src === roomPlayerUrl(arcadeGame.url)) {
      cabinetSender.current = createCabinetSender(target, new URL(frame.src).origin, crypto.randomUUID(), () => setCabinetReady(true));
    }
    if (!supportsOffscreenLifecycle(frame.src)) return;
    arcadeLifecycle.current?.dispose();
    const lifecycle = createArcadeLifecycle(target, new URL(frame.src).origin, crypto.randomUUID());
    arcadeLifecycle.current = lifecycle;
    lifecycle.probe();
  }, [arcadeGame, stopArcade]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      arcadeLifecycle.current?.receive(event);
      cabinetSender.current?.receive(event);
    };
    window.addEventListener("message", receive);
    return () => { window.removeEventListener("message", receive); arcadeLifecycle.current?.dispose(); cabinetSender.current?.dispose(); };
  }, []);
  useEffect(() => {
    if (!arcadeActive || !arcadeSuspended) return;
    const lifecycle = arcadeLifecycle.current;
    if (!lifecycle) { stopArcade(); return; }
    void lifecycle.setSuspended(false).then((ok) => {
      if (arcadeLifecycle.current !== lifecycle || pendingArcadeExit.current) return;
      if (ok) setArcadeSuspended(false);
      else stopArcade();
    });
  }, [arcadeActive, arcadeSuspended, stopArcade]);
  useEffect(() => {
    const root = station === "computer" ? deskPanel.current : station === "arcade" ? arcadePanel.current : panel.current;
    if (!showPanel || lower || !root || (inception && station !== "whiteboard")) return;
    const focusTarget = () => {
      const view = root.querySelector("[data-desk-view]:not([hidden])") ?? root;
      const el = view.querySelector<HTMLElement>("[data-cabinet-selected]") ?? view.querySelector<HTMLElement>("[data-autofocus]");
      el?.focus({ preventScroll: true });
      return !!el;
    };
    if (focusTarget()) return;
    // The panel's content loads on its own: hold focus on the panel, then hand it over.
    root.focus({ preventScroll: true });
    const mo = new MutationObserver(() => {
      if (document.activeElement !== root || focusTarget()) mo.disconnect();
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [showPanel, station, game, lower, inception]); // also after a game opens or closes

  const retry = useCallback(() => {
    setLost(false);
    setReady(false);
    setCompiled(false);
    setCanvasKey((k) => k + 1);
  }, []);

  const controlGame = useCallback((input: ArcadeInput) => {
    localCabinet.current = input;
    if (arcadeGame) cabinetSender.current?.update({ ...input, buttons: roomCabinetWireButtons(arcadeGame.url, input.buttons) });
    setArcade(input);
  }, [arcadeGame, setArcade]);

  // The cabinet mirrors the running game's input, reported by the game's arcade bridge.
  // Only the open game's own frame (by origin and window) is listened to.
  useEffect(() => {
    if (station !== "arcade" || !game) return;
    const mapper = createMapper(game.controls ?? "keys");
    const hasLocalInput = () => { const { x, y, buttons } = localCabinet.current; return Boolean(x || y || buttons); };
    const origins = new Set([new URL(game.url).origin, new URL(frameUrl(game.url)).origin]);
    const onMessage = (e: MessageEvent) => {
      if (!origins.has(e.origin)) return;
      const frame = arcadePanel.current?.querySelector("iframe");
      if (!frame || e.source !== frame.contentWindow) return;
      const m = parseBridgeMessage(e.data);
      if (m && !hasLocalInput()) setArcade(mapper.feed(m));
    };
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = mapper.decay((now - last) / 1000);
      last = now;
      if (next && !hasLocalInput()) setArcade(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      cancelAnimationFrame(raf);
      setArcade(IDLE);
    };
  }, [station, game, setArcade]);

  useEffect(() => {
    if (!ready) return;
    // A short delay rather than requestIdleCallback (Safari has none).
    const id = setTimeout(() => void loadPanels(), 600);
    return () => clearTimeout(id);
  }, [ready]);

  const scrubStation = slide === null ? null : STATIONS[slide];
  const deskInteractive = !inception && deskActive && !scrubStation;
  const depthInputActive = deskInteractive || (arcadeActive && !scrubStation);
  const depthInput = useRef<HTMLDivElement>(null);
  const paused = ((!!game || inceptionOpen || (pongOpen && settled)) && !scrubStation) || hidden;
  const dragging = useRoom((s) => s.dragging);
  const discoActive = useRoom((s) => s.brokenLamps.length === LAMPS.length);
  // Outline glow on hover or keyboard focus, but not around a station that is already open.
  const resetShown = changed && !showPanel;
  const glow = !dragging && hovered && !(open && station === hovered) ? hovered : null;

  const headerObscuresStation = station !== null;

  return (
    <div
      className="fixed inset-0 z-10 h-dvh w-full select-none overflow-hidden bg-[#0b0908] text-white"
      ref={roomRoot}
      data-room
      data-room-dragging={dragging || undefined}
      data-station={station ?? "overview"}
      data-open={open ? "true" : "false"}
      data-settled={settled ? "true" : "false"}
      data-quality={quality}
      data-room-disco={discoActive}
      data-room-rubik-magic={rubikMagic ? "active" : "idle"}
      data-room-rubik-moves={rubikMoves.length}
      data-room-rubik-celebration={rubikCelebration}
      data-ready={ready ? "true" : "false"}
      data-glow={glow ?? "none"}
    >
      <div ref={depthInput} className={cn("absolute inset-0 z-0", !depthInputActive && !lower && "pointer-events-none")} style={{ touchAction: "pinch-zoom" }} />
      <SceneBoundary key={`b${canvasKey}`} onRetry={retry}>
        <Canvas
          key={canvasKey}
          className="z-10"
          shadows={quality === "high" ? "soft" : false}
          dpr={bufferQuality === "high" ? [1, 2] : bufferQuality === "low" ? [1, 1.5] : 1}
          // preserveDrawingBuffer: the liquid glass controls read this canvas (RoomGlass) on their own frames.
          gl={{ antialias: quality !== "minimal", powerPreference: "high-performance", stencil: false, preserveDrawingBuffer: true }}
          camera={{ fov: FOV, near: 0.05, far: 40, position: [0, 2, 4] }}
          data-room-canvas
          // The room owns overview gestures; an open station leaves native page pinch alone.
          style={{ touchAction: station === null ? "none" : "pinch-zoom", pointerEvents: depthInputActive || lower ? "none" : "auto" }}
          frameloop={!compiled ? "never" : paused ? "demand" : "always"}
          onCreated={({ gl, scene, camera }) => {
            gl.toneMappingExposure = 1.1;
            const canvas = gl.domElement;
            const ray = new THREE.Raycaster();
            const ndc = new THREE.Vector2();
            wheelScene.current = {
              canvas,
              pick: (x, y) => {
                const bounds = canvas.getBoundingClientRect();
                if (bounds.width <= 0 || bounds.height <= 0 || x < bounds.left || x >= bounds.right ||
                  y < bounds.top || y >= bounds.bottom) return null;
                ndc.set((x - bounds.left) * 2 / bounds.width - 1, 1 - (y - bounds.top) * 2 / bounds.height);
                ray.setFromCamera(ndc, camera);
                const targets = STATIONS.flatMap((id) => scene.getObjectByName("wheel-station-" + id) ?? []);
                // Like station clicks, only the three station groups are valid targets.
                let hit: THREE.Object3D | null = ray.intersectObjects(targets, true)[0]?.object ?? null;
                while (hit) {
                  const id = STATIONS.find((s) => hit?.name === "wheel-station-" + s);
                  if (id) return id;
                  hit = hit.parent;
                }
                return null;
              },
            };
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              setLost(true);
            });
          }}
          onPointerMissed={() => setHovered(null)}
          aria-label="A 3D room with an arcade cabinet, a computer desk and a whiteboard. Use the station buttons below to visit each one."
        >
          <CameraRig lower={lower} station={station} scrubStation={scrubStation} generation={travel.generation} reduced={reduced} pan={pan} onArrive={arrive} />
          {coinDoorEnabled && <CoinPile target={coinTarget} cabinetBottom={cabinetBottom} desktop={!touch} reduced={reduced} minimal={quality === "minimal"} />}
          <PanelTracker station={showPanel && station === "whiteboard" ? station : null} panel={panel} />
          <PanelTracker station={arcadeActive && !scrubStation ? "arcade" : null} panel={arcadePanel} picker={arcadeActive && !arcadeGame} playControls={arcadeActive && !!arcadeGame && !scrubStation} embedded={!!arcadeGame} modeControl={modeControl} />
          <PanelTracker station={deskInteractive ? "computer" : null} panel={deskPanel} embedded={!!deskProject} modeControl={modeControl} />
          <DeskMonitorTracker active={deskInteractive} unlocked={deskUnlocked} visible={!arcadeActive} panel={deskPanel} />
          <ScreenDepthInput active={depthInputActive} input={depthInput} />
          <QualityGovernor quality={quality} onChange={setQuality} paused={paused || !ready} />
          <Room quality={quality} fonts={fonts} reduced={reduced} touch={touch} hovered={hovered} focus={scrubStation ?? (touch ? station ?? glow : glow)} onHover={setHovered} onSelect={openStation} />
          <RoomGlassFollow busy={dragging} />
          <DebugProbe />
          <Precompile onDone={onCompiled} />
        </Canvas>
      </SceneBoundary>

      {/* Vignette: cheap, CSS-only stand-in for a post-processing pass. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.55)_100%)]" />

      {showPanel && station === "whiteboard" && (
        <div
          ref={panel}
          data-room-panel={station}
          role="region"
          aria-label={STATION_LABEL[station]}
          tabIndex={-1}
          inert={!!scrubStation}
          className={cn("pointer-events-none absolute left-0 top-0 z-20 outline-none", scrubStation && "invisible")}
          style={{ width: 0, height: 0 }}
        >
          <WhiteboardMarker />
        </div>
      )}

      {!inception && coinDoorEnabled && open && station === "arcade" && !arcadeGame && (
        <CoinControls active={showPanel && !scrubStation} lower={lower} move={moveCabinet} exit={overview} target={coinTarget} cabinetBottom={cabinetBottom} background={depthInput} wheelActivity={lastWheelActivity} />
      )}
      {!inception && (arcadeActive || arcadeGame || (station === "arcade" && open && travel.lower !== undefined)) && (
        <div ref={arcadePanel} data-room-panel={arcadeActive ? "arcade" : undefined} data-arcade-view={arcadeGame ? "game" : "picker"}
          role="region" aria-label={STATION_LABEL.arcade} tabIndex={-1}
          hidden={!arcadeActive} inert={!arcadeActive || !!scrubStation}
          className={cn("absolute left-0 top-0 z-[6] outline-none", scrubStation && "invisible", arcadeActive && !reduced && "animate-[room-panel-in_.35s_ease-out_both]")}
          >
          {arcadeGame ? (
            <>
              <EmbedPlayer item={arcadeGame} isGame onClose={stopArcade} onFrameLoad={bindArcade} />
              {arcadeActive && !scrubStation && <ArcadePlayControls input={controlGame} actionLabels={cabinetActions} />}
            </>
          ) : (
            <ArcadePanel onPick={(g) => { setArcadeGame(g); trackEvent("room_game", { game: g.title }); }} />
          )}
        </div>
      )}

      {/* Before first use only the local sign-in screen is mounted. Keep an opened workspace in place. */}
      <div
        ref={deskPanel}
        data-room-panel={deskInteractive ? "computer" : undefined}
        data-desk-presentation={deskInteractive ? "active" : "preview"}
        role="region"
        aria-label={STATION_LABEL.computer}
        tabIndex={-1}
        hidden={arcadeActive}
        inert={!deskInteractive}
        aria-hidden={!deskInteractive || undefined}
        className={cn("absolute left-0 top-0 z-[5] origin-top-left overflow-hidden outline-none", !deskInteractive && "pointer-events-none")}
        style={{ width: 0, height: 0 }}
      >
        {inception ? null : deskUnlocked ? (
          <div data-desk-view hidden={!!deskProject || inceptionOpen} inert={!!deskProject || inceptionOpen} className="h-full w-full">
            <ComputerPanel onPick={setDeskProject} onInception={() => setInceptionOpen(true)} />
          </div>
        ) : (
          <DeskWelcome />
        )}
        {/* The user-opened frame is also the physical monitor preview; never mount a second copy. */}
        {!inception && inceptionOpen && deskInteractive && <InceptionBrowser onClose={closeInception} />}
        {deskProject && (
          <div data-desk-view className="h-full w-full">
            <EmbedPlayer item={deskProject} isGame={false} onClose={closeGame} />
          </div>
        )}
      </div>

      {inception && pongOpen && showPanel && (station === "arcade" || station === "computer") && (
        <div className="absolute inset-x-0 top-0 bottom-[84px] z-40 grid place-items-center bg-black/75 p-2 [@media(max-height:499px)]:bottom-[60px]">
          <InceptionPong onClose={overview} />
        </div>
      )}

      {/* Keep the top inset measurement stable while a station owns the screen. */}
      <header
        data-explore-header
        aria-hidden={headerObscuresStation || undefined}
        inert={headerObscuresStation}
        className={cn("pointer-events-none absolute inset-x-0 top-0 z-30 border-b border-transparent", headerObscuresStation && "invisible")}
      >
        <SiteHeaderRow explore modeRef={modeControl}
          utility={inception ? null : <RoomAudio shown={station === null && ready} discoActive={discoActive} />}
          action={
            <button
                    type="button"
                    onClick={() => { resetRoom(); setDeskProject(null); setDeskUnlocked(false); stopArcade(); overview(); }}
                    aria-label="Reset room"
                    title="Reset room"
                    tabIndex={resetShown ? 0 : -1}
                    aria-hidden={!resetShown}
                    data-room-reset={resetShown ? "shown" : "hidden"}
                    data-glass-host=""
                    className={cn(
                      "relative grid size-11 place-items-center rounded-full border border-white/15 bg-black/45 text-white/85 shadow-2xl backdrop-blur-xl transition-[opacity,transform] duration-200 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                      reduced && "transition-none",
                      resetShown ? "pointer-events-auto opacity-100" : "pointer-events-none scale-90 opacity-0",
                    )}
                  >
                    <RoomGlass />
                    {resetShown && !reduced && <RoomAttentionSweep target="reset" />}
                    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-5", resetShown && !reduced && "relative")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 1 0 3-6.7" />
                      <path d="M3 4v5h5" />
                    </svg>
                  </button>
          }
        />
      </header>

      <nav
        aria-label="Room stations"
        className="absolute inset-x-0 bottom-0 z-30 flex min-h-[84px] items-center justify-center gap-2 pb-[max(12px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] pt-2 [@media(max-height:499px)]:min-h-[60px] [@media(max-height:499px)]:pb-2"
      >
        <button
          ref={(el) => {
            dock.current.overview = el;
          }}
          type="button"
          aria-pressed={station === null}
          onClick={overview}
          data-glass-host=""
          className="room-dock-btn room-glass"
        >
          <RoomGlass />
          {station !== null && (
            <svg aria-hidden viewBox="0 0 16 16" className="-ml-1 mr-0.5 size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3 5 8l5 5" />
            </svg>
          )}
          {station === null ? "Overview" : "Back"}
        </button>
        {/* One gapless rail: every pixel of it belongs to a station (see dockSegment). */}
        <div className="room-rail" data-room-rail data-sliding={slide !== null || undefined} data-slide-off={slideOff || undefined} {...railEvents}>
          {/* CSS glass until the liquid glass draws (and for good without WebGL2): it then fades out. */}
          <span aria-hidden className="room-glass pointer-events-none absolute inset-0 rounded-full" />
          <span aria-hidden data-glass-host="" className="room-rail-glass pointer-events-none absolute inset-0 rounded-full">
            <RoomGlass kind="track" trigger="[data-room-rail]" />
          </span>
          <span
            ref={lens}
            aria-hidden
            className="room-lens"
            data-hidden={(slide === null && station === null) || undefined}
            style={{ width: `${100 / STATIONS.length}%`, "--i": lensAt } as React.CSSProperties}
          >
            <span className="room-lens-skin" data-glass-host="">
              <RoomGlass kind="lens" />
            </span>
          </span>
          {STATIONS.map((s, i) => (
            <button
              key={s}
              ref={(el) => {
                dock.current[s] = el;
              }}
              type="button"
              aria-pressed={station === s}
              aria-label={`${STATION_LABEL[s]}: ${s === "arcade" ? "play Dotan's games" : s === "computer" ? "other projects" : "career timeline"}`}
              data-hover={(slide === null ? hovered === s : slide === i && !slideOff) || undefined}
              onFocus={(e) => {
                if (!e.currentTarget.matches(":focus-visible")) return;
                preview(s);
                setHovered(s); // keyboard focus lights the station like a hover
              }}
              onBlur={() => setHovered((h) => (h === s ? null : h))}
              onMouseEnter={() => slidePointer.current === null && setHovered(s)}
              onMouseLeave={() => slidePointer.current === null && setHovered((h) => (h === s ? null : h))}
              // Pointer presses open on release (railEvents); this is the keyboard and assistive path.
              onClick={(e) => {
                if (e.detail > 0 && performance.now() - railReleased.current < 1000) return;
                openStation(s);
              }}
              className="room-seg"
            >
              <span className="room-seg-label">{STATION_LABEL[s]}</span>
            </button>
          ))}
        </div>
      </nav>

      {rubikOpen && ready && !lost && (
        <RubikOverlay moves={rubikMoves} onMove={turnRubik} onClose={closeRubik} reducedMotion={reduced} />
      )}
      {!ready && <LoadingScreen />}
      {lost && (
        <Fallback
          title="Graphics were interrupted"
          body="The browser reset the 3D graphics (this can happen after switching apps or on low memory)."
          onRetry={retry}
        />
      )}
    </div>
  );
}

/** Lets e2e tests find a live object (prop id or lamp id) on screen. Local, staging and previews only. */
function DebugProbe() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (process.env.MINI_DEBUG !== "1") return;
    const v = new THREE.Vector3();
    const w = window as unknown as { __roomScreenOf?: (name: string) => [number, number] | null; __roomScreenBounds?: (name: string) => [number, number, number, number] | null; __roomArcade?: () => unknown; __roomWhiteboard?: () => { hinge: string; angle: number; frontVersion: number; backVersion: number } | null; __roomDiscoMotion?: () => { angle: number; velocity: number; sweep: number[] } | null; __roomLighting?: (id: StationId) => unknown; __roomRubikParticles?: () => { count: number; landed: number } | null; __roomRubikMotion?: () => { angle: number; velocity: number; trail: number; pull: number } | null; __roomScreenDepth?: (id: "computer" | "arcade", placement: "front" | "back" | "home") => void };
    w.__roomScreenOf = (name) => {
      const o = scene.getObjectByName(name);
      if (!o) return null;
      o.getWorldPosition(v).project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
    };
    w.__roomScreenBounds = (name) => {
      const mesh = scene.getObjectByName(name);
      if (!(mesh instanceof THREE.Mesh)) return null;
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox;
      if (!box) return null;
      mesh.updateWorldMatrix(true, false);
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        v.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera);
        const px = ((v.x + 1) / 2) * size.width;
        const py = ((1 - v.y) / 2) * size.height;
        left = Math.min(left, px); right = Math.max(right, px);
        top = Math.min(top, py); bottom = Math.max(bottom, py);
      }
      return [left, top, right, bottom];
    };
    w.__roomArcade = () => useRoom.getState().arcade;
    w.__roomWhiteboard = () => {
      const hinge = scene.getObjectByName("whiteboard-hinge");
      const version = (face: string) => (scene.getObjectByName(face) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial> | undefined)?.material.map?.version ?? 0;
      return hinge ? { hinge: hinge.uuid, angle: hinge.rotation.x, frontVersion: version("whiteboard-front"), backVersion: version("whiteboard-back") } : null;
    };
    w.__roomDiscoMotion = () => {
      const party = scene.getObjectByName("disco-party");
      const spin = party?.getObjectByName("disco-spin");
      if (!spin) return null;
      const sweep = Array.from({ length: 6 }, (_, i) => party?.getObjectByName("disco-head-" + i)?.getObjectByName("disco-moving-head")?.quaternion.toArray() ?? []).flat();
      return { angle: spin.rotation.y, velocity: spin.userData.velocity ?? 0, sweep };
    };
    w.__roomRubikMotion = () => {
      const item = scene.getObjectByName("rubik-visual");
      const trail = scene.getObjectByName("rubik-room-trail") as THREE.InstancedMesh | undefined;
      return item ? {angle:item.userData.angle ?? 0,velocity:item.userData.velocity ?? 0,trail:trail?.count ?? 0,pull:item.position.length()} : null;
    };
    w.__roomRubikParticles = () => {
      const confetti = scene.getObjectByName("rubik-room-confetti") as THREE.InstancedMesh | undefined;
      if (!confetti) return null;
      const matrix = new THREE.Matrix4();
      let landed = 0;
      for (let i = 0; i < confetti.count; i++) {
        confetti.getMatrixAt(i,matrix);
        if (matrix.elements[13] <= 0.018) landed++;
      }
      return { count: confetti.count, landed };
    };
    // Local browser regression fixture: put the real ball on the same screen ray
    // at two depths without depending on the timing of a simulated throw.
    const home = new THREE.Vector3();
    let displaced = false;
    w.__roomScreenDepth = (id, placement) => {
      const ball = scene.getObjectByName("ball");
      if (!ball?.parent) return;
      if (placement === "home") {
        if (displaced) ball.position.copy(home);
        displaced = false;
      } else {
        if (!displaced) home.copy(ball.position);
        displaced = true;
        const { center } = surfaceFor(id, size.width, size.height);
        v.set(...center).sub(camera.position).normalize().multiplyScalar(placement === "front" ? -0.25 : 0.25);
        v.add(new THREE.Vector3(...center));
        ball.position.copy(ball.parent.worldToLocal(v));
      }
      invalidate();
    };
    w.__roomLighting = (id) => {
      const pool = scene.getObjectByName("lamp-pool-" + id) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
      const rim = scene.getObjectByName("station-rim-" + id);
      const beam = scene.getObjectByName("lamp-beam-" + id) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
      const anchor = scene.getObjectByName("lamp-anchor-" + id);
      const fixture = scene.getObjectByName(LAMPS.find((lamp) => lamp.station === id)?.id ?? "");
      return pool && { scale: pool.scale.x, opacity: pool.material.opacity, exposure: gl.toneMappingExposure, rim: rim?.visible,
        beam: beam?.visible ? beam.material.uniforms.strength.value : 0, anchor: anchor?.getWorldPosition(v).toArray(), fixture: fixture?.getWorldPosition(v).toArray() };
    };
    return () => { delete w.__roomScreenOf; delete w.__roomScreenBounds; delete w.__roomArcade; delete w.__roomWhiteboard; delete w.__roomDiscoMotion; delete w.__roomRubikParticles; delete w.__roomRubikMotion; delete w.__roomLighting; delete w.__roomScreenDepth; };
  }, [camera, gl, invalidate, scene, size]);
  return null;
}
