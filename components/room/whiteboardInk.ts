import type { BoardPoint } from "./roomStore";
import { BOARD_ART_HEIGHT, BOARD_ART_WIDTH } from "./whiteboardContent";

export function onBoard([x, y]: BoardPoint): boolean {
  return x >= 0 && x <= BOARD_ART_WIDTH && y >= 0 && y <= BOARD_ART_HEIGHT;
}

/** Intersect the pointer's most recent segment with the physical writing area. */
export function clipBoardSegment(a: BoardPoint, b: BoardPoint): [BoardPoint, BoardPoint] | null {
  let start = 0;
  let end = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, BOARD_ART_WIDTH - a[0]], [-dy, a[1]], [dy, BOARD_ART_HEIGHT - a[1]]]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) start = Math.max(start, t);
    else end = Math.min(end, t);
    if (start > end) return null;
  }
  return [[a[0] + dx * start, a[1] + dy * start], [a[0] + dx * end, a[1] + dy * end]];
}
