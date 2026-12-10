export interface Heightfield {
  minX: number;
  minZ: number;
  cellSize: number;
  columns: number;
  rows: number;
  heights: readonly number[];
}

/** Samples the same two triangles per cell that the terrain mesh renders. */
export function sampleHeightfield(field: Heightfield, x: number, z: number) {
  const column = (x - field.minX) / field.cellSize;
  const row = (z - field.minZ) / field.cellSize;
  if (column < 0 || row < 0 || column > field.columns - 1 || row > field.rows - 1) return undefined;

  const i = Math.min(Math.floor(column), field.columns - 2);
  const j = Math.min(Math.floor(row), field.rows - 2);
  const u = column - i;
  const v = row - j;
  const index = j * field.columns + i;
  const a = field.heights[index];
  const b = field.heights[index + 1];
  const c = field.heights[index + field.columns];
  const d = field.heights[index + field.columns + 1];
  const firstTriangle = u + v <= 1;
  const riseX = firstTriangle ? b - a : d - c;
  const riseZ = firstTriangle ? c - a : d - b;
  const y = firstTriangle ? a + u * riseX + v * riseZ : d - (1 - u) * riseX - (1 - v) * riseZ;
  const length = Math.hypot(riseX, field.cellSize, riseZ);
  return { y, normal: { x: -riseX / length, y: field.cellSize / length, z: -riseZ / length } };
}
