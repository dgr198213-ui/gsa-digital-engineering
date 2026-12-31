import type { Point } from '../domain/model'

export type MeasurementResult = {
  distanceMm: number
  deltaXMm: number
  deltaYMm: number
  angleDeg: number
  startPoint: Point
  endPoint: Point
}

/**
 * Calculates measurement between two points.
 */
export function measureDistance(start: Point, end: Point): MeasurementResult {
  const deltaX = end.x - start.x
  const deltaY = end.y - start.y
  const distance = Math.hypot(deltaX, deltaY)
  const angleRad = Math.atan2(deltaY, deltaX)
  const angleDeg = angleRad * 180 / Math.PI
  
  return {
    distanceMm: distance,
    deltaXMm: deltaX,
    deltaYMm: deltaY,
    angleDeg,
    startPoint: { ...start },
    endPoint: { ...end },
  }
}

/**
 * Calculates area of a polygon (shoelace formula).
 */
export function calculatePolygonArea(points: Point[]): number {
  if (points.length < 3) return 0
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length
    area += points[i].x * points[j].y
    area -= points[j].x * points[i].y
  }
  return Math.abs(area / 2)
}

/**
 * Calculates perimeter of a polygon.
 */
export function calculatePolygonPerimeter(points: Point[]): number {
  if (points.length < 2) return 0
  let perimeter = 0
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length
    perimeter += Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y)
  }
  return perimeter
}

export type SnapMode = 'none' | 'endpoint' | 'midpoint' | 'intersection' | 'center' | 'grid'

export type SnapResult = {
  point: Point
  mode: SnapMode
  snapped: boolean
}

/**
 * Finds the best snap point near the given point.
 */
export function findSnapPoint(
  point: Point,
  entities: { type: string; bounds?: { x: number; y: number; width: number; height: number }; start?: Point; end?: Point }[],
  snapMode: SnapMode,
  toleranceMm: number,
  gridSizeMm = 100,
): SnapResult {
  if (snapMode === 'none') return { point, mode: 'none', snapped: false }
  
  if (snapMode === 'grid') {
    const snapped = {
      x: Math.round(point.x / gridSizeMm) * gridSizeMm,
      y: Math.round(point.y / gridSizeMm) * gridSizeMm,
    }
    return { point: snapped, mode: 'grid', snapped: true }
  }
  
  let bestPoint: Point | null = null
  let bestDistance = toleranceMm
  
  for (const entity of entities) {
    if (entity.type === 'wall' && entity.start && entity.end) {
      if (snapMode === 'endpoint' || snapMode === 'midpoint') {
        const candidates: Point[] = []
        if (snapMode === 'endpoint') {
          candidates.push(entity.start, entity.end)
        } else {
          candidates.push({ x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 })
        }
        for (const candidate of candidates) {
          const dist = Math.hypot(point.x - candidate.x, point.y - candidate.y)
          if (dist < bestDistance) {
            bestDistance = dist
            bestPoint = candidate
          }
        }
      }
    } else if (entity.bounds) {
      const b = entity.bounds
      if (snapMode === 'center') {
        const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
        const dist = Math.hypot(point.x - center.x, point.y - center.y)
        if (dist < bestDistance) {
          bestDistance = dist
          bestPoint = center
        }
      } else if (snapMode === 'endpoint') {
        const corners: Point[] = [
          { x: b.x, y: b.y },
          { x: b.x + b.width, y: b.y },
          { x: b.x + b.width, y: b.y + b.height },
          { x: b.x, y: b.y + b.height },
        ]
        for (const corner of corners) {
          const dist = Math.hypot(point.x - corner.x, point.y - corner.y)
          if (dist < bestDistance) {
            bestDistance = dist
            bestPoint = corner
          }
        }
      }
    }
  }
  
  if (bestPoint) {
    return { point: bestPoint, mode: snapMode, snapped: true }
  }
  
  return { point, mode: snapMode, snapped: false }
}

/**
 * Formats a measurement result for display.
 */
export function formatMeasurement(result: MeasurementResult): string {
  const distance = Math.round(result.distanceMm).toLocaleString('es-ES')
  const angle = result.angleDeg.toFixed(1)
  return `${distance} mm · ${angle}°`
}
