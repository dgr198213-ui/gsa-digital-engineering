import type { AngularDimension, Dimension, DimensionChain, Point, Rect } from './model'

export function dimensionLength(dimension: Dimension): number {
  return Math.hypot(dimension.end.x - dimension.start.x, dimension.end.y - dimension.start.y)
}

export function dimensionOffsetPoints(dimension: Dimension): { start: Point; end: Point } {
  const dx = dimension.end.x - dimension.start.x
  const dy = dimension.end.y - dimension.start.y
  const length = dimensionLength(dimension) || 1
  const ox = -dy / length * dimension.offsetMm
  const oy = dx / length * dimension.offsetMm
  return {
    start: { x: dimension.start.x + ox, y: dimension.start.y + oy },
    end: { x: dimension.end.x + ox, y: dimension.end.y + oy },
  }
}

export function dimensionBounds(dimension: Dimension): Rect {
  const offset = dimensionOffsetPoints(dimension)
  return boundsOfPoints([dimension.start, dimension.end, offset.start, offset.end])
}

export function dimensionLabel(dimension: Dimension): string {
  const formatted = Math.round(dimensionLength(dimension)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return dimension.label?.trim() || `${formatted} mm`
}

export function angularDimensionSweep(dimension: AngularDimension): { startAngle: number; endAngle: number; sweep: number; degrees: number } {
  const startAngle = Math.atan2(dimension.start.y - dimension.vertex.y, dimension.start.x - dimension.vertex.x)
  const rawEnd = Math.atan2(dimension.end.y - dimension.vertex.y, dimension.end.x - dimension.vertex.x)
  let sweep = rawEnd - startAngle
  while (sweep <= -Math.PI) sweep += Math.PI * 2
  while (sweep > Math.PI) sweep -= Math.PI * 2
  return { startAngle, endAngle: startAngle + sweep, sweep, degrees: Math.abs(sweep) * 180 / Math.PI }
}

export function angularDimensionArcPoints(dimension: AngularDimension, segments = 24): Point[] {
  const { startAngle, sweep } = angularDimensionSweep(dimension)
  return Array.from({ length: Math.max(2, segments) + 1 }, (_, index) => {
    const angle = startAngle + sweep * index / Math.max(2, segments)
    return { x: dimension.vertex.x + Math.cos(angle) * dimension.radiusMm, y: dimension.vertex.y + Math.sin(angle) * dimension.radiusMm }
  })
}

export function angularDimensionLabel(dimension: AngularDimension): string {
  return dimension.label?.trim() || `${angularDimensionSweep(dimension).degrees.toFixed(1)}°`
}

export function angularDimensionBounds(dimension: AngularDimension): Rect {
  return boundsOfPoints([dimension.vertex, dimension.start, dimension.end, ...angularDimensionArcPoints(dimension)])
}

export function dimensionChainSegments(chain: DimensionChain): Dimension[] {
  return chain.points.slice(0, -1).map((start, index): Dimension => ({
    id: `${chain.id}-segment-${index + 1}`,
    name: `${chain.name} ${index + 1}`,
    layerId: chain.layerId,
    type: 'dimension',
    start,
    end: chain.points[index + 1],
    offsetMm: chain.offsetMm,
  }))
}

export function dimensionChainBounds(chain: DimensionChain): Rect {
  const segments = dimensionChainSegments(chain)
  return boundsOfPoints(segments.flatMap(segment => {
    const offset = dimensionOffsetPoints(segment)
    return [segment.start, segment.end, offset.start, offset.end]
  }))
}

function boundsOfPoints(points: Point[]): Rect {
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) }
}
