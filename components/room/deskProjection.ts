type XY = readonly [number, number];

/** Widest centered affine panel whose four corners remain inside the projected screen. */
export function insetAffinePanel(corners: readonly [XY, XY, XY, XY], width: number, height: number): string {
  const [a, b, c, d] = corners; // clockwise: top-left, top-right, bottom-right, bottom-left
  const cx = (a[0] + b[0] + c[0] + d[0]) / 4;
  const cy = (a[1] + b[1] + c[1] + d[1]) / 4;
  const ux = (b[0] + c[0] - a[0] - d[0]) / 4;
  const uy = (b[1] + c[1] - a[1] - d[1]) / 4;
  const vx = (d[0] + c[0] - a[0] - b[0]) / 4;
  const vy = (d[1] + c[1] - a[1] - b[1]) / 4;
  let scale = 1;
  for (let i = 0; i < 4; i++) {
    const from = corners[i], to = corners[(i + 1) % 4];
    const nx = from[1] - to[1], ny = to[0] - from[0];
    const room = Math.abs(nx * (cx - from[0]) + ny * (cy - from[1]));
    const extent = Math.abs(nx * ux + ny * uy) + Math.abs(nx * vx + ny * vy);
    if (extent > 0) scale = Math.min(scale, Math.max(0, room - 0.45 * Math.hypot(nx, ny)) / extent);
  }
  return `matrix(${2 * scale * ux / width}, ${2 * scale * uy / width}, ${2 * scale * vx / height}, ${2 * scale * vy / height}, ${cx - scale * (ux + vx)}, ${cy - scale * (uy + vy)})`;
}

let perspectiveSupport: boolean | undefined;

/** Check rendered dimensions: some engines accept matrix3d but drop the w row on a clipped element. */
export function hasPanelPerspective(): boolean {
  if (perspectiveSupport !== undefined) return perspectiveSupport;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;width:32px;height:32px;box-sizing:border-box;overflow:hidden;container-type:inline-size;transform-origin:0 0;transform:matrix3d(1,0,0,0,0,1,0,.03125,0,0,1,0,0,0,0,1)";
  document.body.appendChild(probe);
  // The bottom corners use w = 1 + .03125 × 32 = 2, so the 32px panel should measure 16px.
  perspectiveSupport = probe.getBoundingClientRect().height < 24;
  probe.remove();
  return perspectiveSupport;
}
