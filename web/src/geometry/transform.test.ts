import { describe, it, expect } from 'vitest'
import { worldToScreen, screenToWorld, normalizeRect, distance } from './transform'

describe('geometry transforms', () => {
  it('round trips world and screen coordinates', () => {
    const transform = { origin: { x: 1000, y: 2000 }, scale: 0.1 }
    const point = { x: 3500, y: 4200 }
    const screen = worldToScreen(point, transform, 800)
    const result = screenToWorld(screen, transform, 800)
    expect(result.x).toBeCloseTo(point.x)
    expect(result.y).toBeCloseTo(point.y)
  })

  it('normalizes rectangles regardless of point order', () => {
    expect(normalizeRect({ x: 10, y: 20 }, { x: 0, y: 0 })).toEqual({
      x: 0, y: 0, width: 10, height: 20,
    })
  })

  it('computes Euclidean distance', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
  })
})
