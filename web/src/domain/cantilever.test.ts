import { describe, expect, it } from 'vitest'
import { createCantileverRack, createConventionalRack, regenerateRackSystem } from './rackSystem'

describe('cantilever rack', () => {
  const cantileverInput = {
    x: 0, y: 0,
    depthMm: 900,
    heightMm: 6000,
    levels: 4,
    uprightWidthMm: 120,
    includeAnchors: true,
    includeProtectors: false,
    armCount: 2,
    armLengthMm: 1200,
    columnCount: 3,
    columnSpacingMm: 2000,
    // Required by RackInput but unused for cantilever
    bayCount: 2,
    bayWidthMm: 2700,
    palletsPerLevel: 0,
    palletWidthMm: 0,
    palletDepthMm: 0,
    bracePanels: 0,
  }

  it('creates a cantilever rack with correct typology', () => {
    const system = createCantileverRack(cantileverInput, 'test-cantilever')
    expect(system.typology).toBe('cantilever')
    expect(system.type).toBe('rackSystem')
    expect(system.name).toBe('Sistema cantiléver')
  })

  it('generates columns, base plates, and arms', () => {
    const system = createCantileverRack(cantileverInput, 'test-cantilever')
    const columns = system.parts.filter(p => p.kind === 'cantileverColumn')
    const basePlates = system.parts.filter(p => p.kind === 'basePlate')
    const arms = system.parts.filter(p => p.kind === 'cantileverArm')
    const anchors = system.parts.filter(p => p.kind === 'anchor')
    
    // 3 columns × 2 sides (front/rear) = 6 columns
    expect(columns).toHaveLength(6)
    // 3 columns × 2 sides = 6 base plates
    expect(basePlates).toHaveLength(6)
    // 3 columns × 4 levels × 2 sides × 2 arms = 48 arms
    expect(arms).toHaveLength(48)
    // 3 columns × 2 sides × 2 anchors = 12 anchors
    expect(anchors).toHaveLength(12)
  })

  it('has proper bounds for cantilever', () => {
    const system = createCantileverRack(cantileverInput, 'test-cantilever')
    // bounds should account for arm length on both sides
    expect(system.bounds.width).toBeGreaterThan(4000) // 2 spacings + post + 2*armLength
    expect(system.bounds.height).toBeGreaterThan(3000) // depth + post + 2*armLength
  })

  it('regenerates cantilever correctly', () => {
    const system = createCantileverRack(cantileverInput, 'test-cantilever')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('cantilever')
    expect(regenerated.parts.length).toBe(system.parts.length)
  })

  it('conventional rack still works after changes', () => {
    const conventionalInput = {
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }
    const system = createConventionalRack(conventionalInput, 'test-conventional')
    expect(system.typology).toBe('conventional')
    expect(system.parts.length).toBeGreaterThan(0)
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('conventional')
  })
})
