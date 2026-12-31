import { describe, expect, it } from 'vitest'
import { getRackSystemQuantities, validateConventionalRack } from './parametric'
import { createConventionalRack } from './rackSystem'

const validInput = {
  x: 0, y: 0, bayCount: 3, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
  levels: 4, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
  uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
}

describe('conventional rack parametric definition', () => {
  it('accepts the current default configuration', () => {
    expect(validateConventionalRack(validInput)).toEqual([])
  })

  it('rejects non-finite and out-of-range values', () => {
    const issues = validateConventionalRack({ ...validInput, bayCount: 1.5, heightMm: Number.NaN })
    expect(issues.map(issue => issue.code)).toContain('PARAM_NOT_INTEGER')
    expect(issues.map(issue => issue.code)).toContain('PARAM_NOT_FINITE')
  })

  it('rejects a pallet wider than its allocated bay position', () => {
    const issues = validateConventionalRack({ ...validInput, palletWidthMm: 1400 })
    expect(issues.map(issue => issue.code)).toContain('PALLET_WIDTH_EXCEEDS_SLOT')
  })

  it('rejects a pallet deeper than the rack', () => {
    const issues = validateConventionalRack({ ...validInput, palletDepthMm: 1200 })
    expect(issues.map(issue => issue.code)).toContain('PALLET_DEPTH_EXCEEDS_RACK')
  })

  it('derives a component quantity schedule from generated parts', () => {
    const rack = createConventionalRack(validInput, 'rack-1')
    const quantities = getRackSystemQuantities(rack)
    expect(quantities.total).toBe(rack.parts.length)
    expect(quantities.byKind.upright).toBe(8)
    expect(quantities.byKind.beam).toBe(24)
    expect(quantities.byKind.pallet).toBe(24)
  })
  it('links beam ends through generic connector plates, hook tabs and locking pins', () => {
    const rack = createConventionalRack(validInput, 'rack-connections')
    const beams = rack.parts.filter(part => part.kind === 'beam')
    const partIds = new Set(rack.parts.map(part => part.id))
    expect(beams).toHaveLength(validInput.bayCount * validInput.levels * 2)
    expect(rack.parts.filter(part => part.kind === 'connector')).toHaveLength(beams.length * 2)
    expect(rack.parts.filter(part => part.kind === 'lockingPin')).toHaveLength(beams.length * 2)
    expect(rack.parts.filter(part => part.kind === 'connectorHook')).toHaveLength(beams.length * 6)
    const frontBeam = beams.find(part => part.name.endsWith('frente'))!
    const rearBeam = beams.find(part => part.name.endsWith('fondo'))!
    expect(frontBeam.y).toBe(1005)
    expect(rearBeam.y).toBe(-5)
    const frontConnector = rack.parts.find(part => part.kind === 'connector' && part.name.includes('frente'))!
    const rearConnector = rack.parts.find(part => part.kind === 'connector' && part.name.includes('fondo'))!
    expect(frontConnector.y).toBe(1020)
    expect(rearConnector.y).toBe(10)
    for (const beam of beams) {
      expect(beam.connections).toHaveLength(2)
      expect(beam.connections?.map(connection => connection.role)).toEqual(['beam-end-left', 'beam-end-right'])
      expect(beam.connections?.every(connection => connection.family === 'generic-beam-connector' && rack.parts.find(part => part.id === connection.targetPartId)?.kind === 'connector')).toBe(true)
      expect(beam.connections?.every(connection =>
        connection.family === 'generic-beam-connector' &&
        connection.manufacturerDetail === 'unspecified' &&
        partIds.has(connection.targetPartId) &&
        rack.parts.find(part => part.id === connection.targetPartId)?.kind === 'connector',
      )).toBe(true)
    }
  })

  it('includes the outer upright and base plate extents in the system bounds', () => {
    const rack = createConventionalRack(validInput, 'rack-bounds')
    expect(rack.bounds.x).toBe(-45)
    expect(rack.bounds.y).toBe(-45)
    expect(rack.bounds.width).toBe(validInput.bayCount * validInput.bayWidthMm + 90)
    expect(rack.bounds.height).toBe(validInput.depthMm + 90)
  })

  it('generates explicit 3D endpoints for alternating vertical-frame diagonals', () => {
    const rack = createConventionalRack(validInput, 'rack-geometry')
    const diagonals = rack.parts.filter(part => part.kind === 'diagonal' && part.name.startsWith('Diagonal bastidor'))
    expect(diagonals).toHaveLength((validInput.bayCount + 1) * validInput.bracePanels)
    expect(diagonals.every(part => part.axis && part.axis.start.x === part.axis.end.x)).toBe(true)
    expect(diagonals.every(part => part.axis && part.axis.start.y !== part.axis.end.y && part.axis.start.z !== part.axis.end.z)).toBe(true)
    expect(diagonals[0].axis?.start.z).toBeLessThan(diagonals[0].axis?.end.z ?? 0)
    expect(diagonals[1].axis?.start.z).toBeLessThan(diagonals[1].axis?.end.z ?? 0)
    expect(diagonals[0].axis?.end.y).toBe(diagonals[1].axis?.start.y)
  })

})
