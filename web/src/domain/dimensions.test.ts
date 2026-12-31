import { describe, expect, it } from 'vitest'
import { angularDimensionArcPoints, angularDimensionBounds, angularDimensionLabel, angularDimensionSweep, dimensionBounds, dimensionChainBounds, dimensionChainSegments, dimensionLabel, dimensionLength, dimensionOffsetPoints } from './dimensions'
import type { Dimension } from './model'

const dimension: Dimension = {
  id: 'dim-1', name: 'Cota 3000', layerId: 'annotations', type: 'dimension',
  start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, offsetMm: 250,
}

describe('2D dimensions', () => {
  it('calculates true plan distance and formats the automatic label in millimetres', () => {
    expect(dimensionLength(dimension)).toBe(3000)
    expect(dimensionLabel(dimension)).toBe('3.000 mm')
  })

  it('supports a custom label without changing the measured geometry', () => {
    expect(dimensionLabel({ ...dimension, label: 'Luz libre' })).toBe('Luz libre')
    expect(dimensionLength({ ...dimension, label: 'Luz libre' })).toBe(3000)
  })

  it('computes parallel offset points and bounding box', () => {
    expect(dimensionOffsetPoints(dimension)).toEqual({
      start: { x: 0, y: 250 }, end: { x: 3000, y: 250 },
    })
    expect(dimensionBounds(dimension)).toEqual({ x: 0, y: 0, width: 3000, height: 250 })
  })
})

describe('angular and chained dimensions', () => {
  const angular = { id:'angle-1', name:'Ángulo', layerId:'annotations', type:'angularDimension' as const, vertex:{x:0,y:0}, start:{x:1000,y:0}, end:{x:0,y:1000}, radiusMm:500 }
  const chain = { id:'chain-1', name:'Cadena', layerId:'annotations', type:'dimensionChain' as const, points:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1500}], offsetMm:200 }

  it('calculates the smaller included angle and arc coordinates', () => {
    expect(angularDimensionSweep(angular).degrees).toBeCloseTo(90)
    expect(angularDimensionLabel(angular)).toBe('90.0°')
    expect(angularDimensionArcPoints(angular, 2)).toHaveLength(3)
    expect(angularDimensionBounds(angular).width).toBe(1000)
  })

  it('splits a dimension chain into independently measured consecutive segments', () => {
    const segments = dimensionChainSegments(chain)
    expect(segments).toHaveLength(2)
    expect(segments.map(dimensionLength)).toEqual([1000,1500])
    expect(dimensionChainBounds(chain).width).toBeGreaterThanOrEqual(1000)
  })
})
