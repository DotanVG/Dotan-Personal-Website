export const COURT = { width: 360, height: 216, paddle: 48, inset: 18, radius: 4 } as const;
export type PongState = { x: number; y: number; vx: number; vy: number; player: number; cpu: number; scores: [number, number] };
export const newPong = (): PongState => ({ x: 180, y: 108, vx: 132, vy: 58, player: 108, cpu: 108, scores: [0, 0] });
const clamp = (y: number, min: number, max: number) => Math.min(max, Math.max(min, y));
export const paddleY = (y: number) => clamp(y, COURT.paddle / 2, COURT.height - COURT.paddle / 2);

export function stepPong(s: PongState, seconds: number, direction: number, pointerY: number | null): boolean {
  const dt = clamp(seconds, 0, 0.035);
  const { width, height, paddle, inset, radius } = COURT;
  const oldX = s.x;
  s.player = paddleY(pointerY ?? s.player + direction * dt * 265);
  s.cpu = paddleY(s.cpu + clamp((s.vx > 0 ? s.y : height / 2) - s.cpu, -102 * dt, 102 * dt));
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (s.y < radius || s.y > height - radius) {
    s.y = clamp(s.y, radius, height - radius);
    s.vy *= -1;
  }
  const incomingLeft = s.vx < 0 && oldX >= inset + radius && s.x <= inset + radius;
  const incomingRight = s.vx > 0 && oldX <= width - inset - radius && s.x >= width - inset - radius;
  if (incomingLeft || incomingRight) {
    const offset = s.y - (incomingLeft ? s.player : s.cpu);
    if (Math.abs(offset) <= paddle / 2 + radius) {
      s.x = incomingLeft ? inset + radius : width - inset - radius;
      s.vx = (incomingLeft ? 1 : -1) * Math.min(284, Math.abs(s.vx) * 1.08);
      s.vy = clamp(offset / (paddle / 2), -1, 1) * 132;
    }
  }
  if (s.x >= -radius && s.x <= width + radius) return false;
  const point = s.x > width ? 0 : 1;
  s.scores[point]++;
  Object.assign(s, { x: width / 2, y: height / 2, vx: point === 0 ? -132 : 132, vy: (s.scores[0] + s.scores[1]) % 2 ? -60 : 58 });
  return true;
}
