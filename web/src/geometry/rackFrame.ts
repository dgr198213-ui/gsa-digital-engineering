export type Segment = { start: { x: number; y: number }; end: { x: number; y: number } }

/**
 * Generates the vertical-plane frame lattice.
 * Each diagonal spans the rack depth and advances one pitch up the frame,
 * alternating its start/end side to form a continuous zigzag.
 * x = local rack depth; y = elevation. All dimensions are millimetres.
 */
export function createFrameBracing(depthMm: number, heightMm: number, uprightWidthMm: number, diagonals: number): Segment[] {
  if (![depthMm, heightMm, uprightWidthMm, diagonals].every(Number.isFinite) ||
      depthMm <= 2 * uprightWidthMm || heightMm <= 0 || uprightWidthMm <= 0 ||
      diagonals < 1 || !Number.isInteger(diagonals)) return []
  const pitch = heightMm / diagonals
  const near = uprightWidthMm
  const far = depthMm - uprightWidthMm
  return Array.from({ length: diagonals }, (_, index) => ({
    start: { x: index % 2 === 0 ? near : far, y: index * pitch },
    end: { x: index % 2 === 0 ? far : near, y: (index + 1) * pitch },
  }))
}

/**
 * Generates schematic longitudinal bracing in the horizontal plan plane.
 * Each diagonal spans one bay and alternates across rack depth, creating
 * a continuous zigzag along the rack row. x = rack length; y = rack depth.
 */
export function createHorizontalBracing(lengthMm: number, depthMm: number, panels: number): Segment[] {
  if (![lengthMm, depthMm, panels].every(Number.isFinite) ||
      lengthMm <= 0 || depthMm <= 0 || panels < 1 || !Number.isInteger(panels)) return []
  const pitch = lengthMm / panels
  return Array.from({ length: panels }, (_, index) => ({
    start: { x: index * pitch, y: index % 2 === 0 ? 0 : depthMm },
    end: { x: (index + 1) * pitch, y: index % 2 === 0 ? depthMm : 0 },
  }))
}
