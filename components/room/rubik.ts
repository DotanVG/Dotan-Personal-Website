export type RubikAxis = "x" | "y" | "z";
export type RubikLayer = -1 | 0 | 1;
export type RubikDirection = -1 | 1;
export type RubikMove = { axis: RubikAxis; layer: RubikLayer; direction: RubikDirection };
export type RubikVector = [number, number, number];
export type RubikSticker = { normal: RubikVector; color: string };
export type RubikCubie = { id: number; position: RubikVector; stickers: RubikSticker[] };

const coordinate = { x: 0, y: 1, z: 2 } as const;
const faces: RubikSticker[] = [
  { normal: [1, 0, 0], color: "#e63147" },
  { normal: [-1, 0, 0], color: "#ff8b26" },
  { normal: [0, 1, 0], color: "#f4f5fb" },
  { normal: [0, -1, 0], color: "#ffd83f" },
  { normal: [0, 0, 1], color: "#24c27a" },
  { normal: [0, 0, -1], color: "#3577e7" },
];

function solvedCubies(): RubikCubie[] {
  const cubies: RubikCubie[] = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (x === 0 && y === 0 && z === 0) continue;
    const position: RubikVector = [x, y, z];
    cubies.push({
      id: cubies.length, position,
      stickers: faces.filter(({ normal }) =>
        normal.every((component, index) => component === 0 || position[index] === component)
      ).map(({ normal, color }) => ({ normal: [...normal], color })),
    });
  }
  return cubies;
}

// Whole-layer integer quarter-turns preserve sticker/cubie identity and cannot create an illegal state.
export function rotateRubikVector([x, y, z]: RubikVector, axis: RubikAxis, direction: RubikDirection): RubikVector {
  const d = direction;
  const result: RubikVector = axis === "x" ? [x, -z * d, y * d] :
    axis === "y" ? [z * d, y, -x * d] : [-y * d, x * d, z];
  return result.map(value => value || 0) as RubikVector;
}

export function rubikCubies(moves: readonly RubikMove[]): RubikCubie[] {
  const cubies = solvedCubies();
  for (const move of moves) {
    for (const cubie of cubies) {
      if (cubie.position[coordinate[move.axis]] !== move.layer) continue;
      cubie.position = rotateRubikVector(cubie.position, move.axis, move.direction);
      cubie.stickers = cubie.stickers.map(sticker => ({
        color: sticker.color,
        normal: rotateRubikVector(sticker.normal, move.axis, move.direction),
      }));
    }
  }
  return cubies;
}

export function initialRubikMoves(): RubikMove[] {
  // Fixed reproducible legal scramble (rather than independently randomized stickers).
  return [
    { axis: "x", layer: 1, direction: 1 },
    { axis: "y", layer: 1, direction: -1 },
    { axis: "z", layer: 1, direction: 1 },
    { axis: "x", layer: -1, direction: -1 },
    { axis: "y", layer: -1, direction: 1 },
    { axis: "z", layer: 0, direction: -1 },
    { axis: "x", layer: 0, direction: 1 },
    { axis: "y", layer: 1, direction: 1 },
    { axis: "z", layer: -1, direction: -1 },
    { axis: "x", layer: 1, direction: -1 },
    { axis: "y", layer: 0, direction: 1 },
    { axis: "z", layer: 1, direction: 1 },
  ];
}

export function inverseRubikMoves(moves: readonly RubikMove[]): RubikMove[] {
  return [...moves].reverse().map(move => ({ ...move, direction: move.direction === 1 ? -1 : 1 }));
}

export function appendRubikMove(moves: readonly RubikMove[], move: RubikMove): RubikMove[] {
  const last = moves.at(-1);
  if (last && last.axis === move.axis && last.layer === move.layer && last.direction !== move.direction) {
    return moves.slice(0, -1);
  }
  return [...moves, move];
}

export function isRubikSolved(moves: readonly RubikMove[]): boolean {
  const cubies = rubikCubies(moves);
  return faces.every(({ normal }) => {
    const colors = cubies.flatMap(cubie => cubie.stickers
      .filter(sticker => sticker.normal.every((value, i) => value === normal[i]))
      .map(sticker => sticker.color));
    return colors.length === 9 && colors.every(color => color === colors[0]);
  });
}

export type RubikOrbit = { pitch: number; yaw: number };
const radians = Math.PI / 180;

// CSS root rotates yaw then pitch; convert y-up model to y-down screen coordinates first.
export function projectRubikVector([x, y, z]: RubikVector, { pitch, yaw }: RubikOrbit): [number, number] {
  const a = yaw * radians, b = pitch * radians;
  const rotatedX = Math.cos(a) * x + Math.sin(a) * z;
  const rotatedZ = -Math.sin(a) * x + Math.cos(a) * z;
  return [rotatedX, -Math.cos(b) * y - Math.sin(b) * rotatedZ];
}

export function rubikSwipeMove(position: RubikVector, normal: RubikVector, dx: number, dy: number, orbit: RubikOrbit): RubikMove | null {
  if (Math.hypot(dx, dy) < 8) return null;
  const tangentAxes: RubikVector[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let chosen: RubikVector | null = null;
  let score = 0;
  for (const tangent of tangentAxes) {
    if (normal.some((value, i) => value * tangent[i] !== 0)) continue;
    const [sx, sy] = projectRubikVector(tangent, orbit);
    const length = Math.hypot(sx, sy);
    if (length < 0.22) continue;
    const dot = (dx * sx + dy * sy) / length;
    if (Math.abs(dot) <= score) continue;
    score = Math.abs(dot);
    chosen = tangent.map(value => value * Math.sign(dot)) as RubikVector;
  }
  if (!chosen) return null;
  // n × tangent chooses the signed turn axis; the touched cubie selects its layer.
  const [nx, ny, nz] = normal, [tx, ty, tz] = chosen;
  const axisVector = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
  const i = axisVector.findIndex(value => value !== 0);
  if (i < 0) return null;
  return { axis: (["x", "y", "z"] as const)[i], layer: position[i] as RubikLayer, direction: Math.sign(axisVector[i]) as RubikDirection };
}