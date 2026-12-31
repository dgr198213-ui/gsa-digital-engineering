import { describe, expect, it } from 'vitest'
import {
  measureDistance,
  calculatePolygonArea,
  calculatePolygonPerimeter,
  findSnapPoint,
  formatMeasurement,
} from './measurement'

describe('measurement', () => {
  it('measures distance between two points', () => {
    const result = measureDistance({ x: 0, y: 0 }, { x: 3000, y: 4000 })
    expect(result.distanceMm).toBe(5000) // 3-4-5 triangle
    expect(result.deltaXMm).toBe(3000)
    expect(result.deltaYMm).toBe(4000)
  })

  it('calculates angle correctly', () => {
    const result = measureDistance({ x: 0, y: 0 }, { x: 1000, y: 0 })
    expect(result.angleDeg).toBe(0)
    
    const result2 = measureDistance({ x: 0, y: 0 }, { x: 0, y: 1000 })
    expect(result2.angleDeg).toBe(90)
  })

  it('calculates polygon area', () => {
    const square = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }]
    expect(calculatePolygonArea(square)).toBe(1000000) // 1000 x 1000
  })

  it('calculates polygon perimeter', () => {
    const square = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }]
    expect(calculatePolygonPerimeter(square)).toBe(4000) // 4 × 1000
  })

  it('finds grid snap point', () => {
    const result = findSnapPoint({ x: 1234, y: 5678 }, [], 'grid', 100, 100)
    expect(result.snapped).toBe(true)
    expect(result.point.x).toBe(1200)
    expect(result.point.y).toBe(5700)
  })

  it('finds endpoint snap point', () => {
    const entities = [
      { type: 'wall', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } },
    ]
    const result = findSnapPoint({ x: 50, y: 50 }, entities, 'endpoint', 100)
    expect(result.snapped).toBe(true)
    expect(result.point.x).toBe(0)
    expect(result.point.y).toBe(0)
  })

  it('finds midpoint snap point', () => {
    const entities = [
      { type: 'wall', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } },
    ]
    const result = findSnapPoint({ x: 480, y: 50 }, entities, 'midpoint', 100)
    expect(result.snapped).toBe(true)
    expect(result.point.x).toBe(500)
    expect(result.point.y).toBe(0)
  })

  it('formats measurement result', () => {
    const result = measureDistance({ x: 0, y: 0 }, { x: 3000, y: 4000 })
    const formatted = formatMeasurement(result)
    expect(formatted).toContain('5000')
    expect(formatted).toContain('mm')
    expect(formatted).toContain('°')
  })
})
