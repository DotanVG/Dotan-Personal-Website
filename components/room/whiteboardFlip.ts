import type { BoardInk } from "./roomStore";

/** Live interaction state for the one physical board mesh. */
export const whiteboardPose: { angle: number; detail: string | null; marker: BoardInk | "eraser" | null } = { angle: 0, detail: null, marker: null };

export function whiteboardCompanyLabel(name: string) {
  // The standalone career records keep their source spelling and legal suffixes.
  if (/^kanomi(?:\s*[,\.]?\s*ltd\.?)?$/i.test(name.trim())) return name.trim().replace(/\s*[,\.]?\s*ltd\.?$/i, "");
  if (/^electra megason(?:\s*[,\.]?\s*ltd\.?)?$/i.test(name.trim())) return "Electra Megason";
  return name;
}

export function whiteboardFace(angle: number) {
  return Math.cos(angle) < 0 ? "back" : "front";
}

export function whiteboardReadableAngle(angle: number) {
  return angle - Math.round(angle / Math.PI) * Math.PI;
}

/** Predict the lightly damped coast, then settle to a face rather than a crooked stop. */
export function whiteboardStop(angle: number, start: number, velocity: number) {
  const travel = angle - start;
  const direction = Math.sign(travel || velocity || 1);
  const coast = Math.max(-Math.PI * 5, Math.min(Math.PI * 5, velocity * 0.36));
  const projected = angle + coast;
  let turns = Math.round(projected / Math.PI);
  const startTurn = Math.round(start / Math.PI);
  if (Math.abs(travel) > 0.14 && (turns - startTurn) * direction < 1) turns = startTurn + direction;
  return turns * Math.PI;
}
