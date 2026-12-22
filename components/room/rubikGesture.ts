import type { RubikMove } from "./rubik";

/** Screen-space gesture, independent of the camera drag plane or physics framerate. */
export type CirclePoint = readonly [number, number];
export function circleGesture(points: readonly CirclePoint[]): boolean {
  if (points.length < 10) return false;
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const radius = (w + h) / 4;
  if (radius < 22 || Math.min(w,h) / Math.max(w,h) < 0.58) return false;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  let net = 0, total = 0, previous = Math.atan2(points[0][1] - cy, points[0][0] - cx);
  for (const p of points.slice(1)) {
    if (Math.hypot(p[0] - cx, p[1] - cy) < radius * 0.43) return false;
    const angle = Math.atan2(p[1] - cy, p[0] - cx);
    const delta = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    if (Math.abs(delta) > Math.PI * 0.70) return false;
    net += delta;
    total += Math.abs(delta);
    previous = angle;
  }
  return Math.abs(net) >= Math.PI * 1.65 && Math.abs(net) / Math.max(total, 1) > 0.84
    && Math.hypot(points[0][0] - points.at(-1)![0], points[0][1] - points.at(-1)![1]) < radius * 1.1;
}
export function addCirclePoint(points: CirclePoint[], point: CirclePoint): void {
  const last = points.at(-1);
  if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 4) return;
  points.push(point);
  if (points.length > 100) points.shift();
}
export function undoRubikMove(move: RubikMove): RubikMove {
  return { ...move, direction: move.direction === 1 ? -1 : 1 };
}
