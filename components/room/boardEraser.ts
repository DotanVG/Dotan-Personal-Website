import type { BoardPoint, BoardStroke } from "./roomStore";

export const BOARD_ERASER_RADIUS = 21;

/** Remove only the pieces of the active face's user paths that enter the eraser. */
export function eraseBoardInk(strokes: readonly BoardStroke[], face: string, at: BoardPoint): readonly BoardStroke[] {
  const rr = BOARD_ERASER_RADIUS ** 2;
  let changed = false;
  const result = strokes.flatMap((stroke) => {
    if (stroke.face !== face || !stroke.points.length) return [stroke];
    const distance = (p: BoardPoint) => (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2;
    if (stroke.points.length === 1) {
      if (distance(stroke.points[0]) >= rr) return [stroke];
      changed = true;
      return [];
    }
    let edited = false, current: BoardPoint[] = [];
    const parts: BoardPoint[][] = [];
    const flush = () => { if (current.length) parts.push(current); current = []; };
    const push = (p: BoardPoint) => {
      const last = current.at(-1);
      if (!last || Math.abs(last[0]-p[0])+Math.abs(last[1]-p[1]) > 1e-5) current.push(p);
    };
    for (let i=1; i<stroke.points.length; i++) {
      const a=stroke.points[i-1], b=stroke.points[i], dx=b[0]-a[0], dy=b[1]-a[1];
      const q=dx*dx+dy*dy, dot=(a[0]-at[0])*dx+(a[1]-at[1])*dy;
      const c=distance(a)-rr, discr=dot*dot-q*c;
      const lo=q&&discr>0 ? Math.max(0,(-dot-Math.sqrt(discr))/q) : 1;
      const hi=q&&discr>0 ? Math.min(1,(-dot+Math.sqrt(discr))/q) : 0;
      if (hi<=lo) { push(a); push(b); continue; }
      edited=true;
      if (lo>0) { push(a); push([a[0]+dx*lo,a[1]+dy*lo]); }
      flush();
      if (hi<1) { push([a[0]+dx*hi,a[1]+dy*hi]); push(b); }
    }
    if (!edited) return [stroke];
    changed=true; flush();
    return parts.map(points=>({...stroke, points}));
  });
  return changed?result:strokes;
}
