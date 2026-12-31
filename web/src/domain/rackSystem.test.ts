import { describe, expect, it } from 'vitest'
import { createConventionalRack, getOrphanedRackOverrideKeys, regenerateRackSystem } from './rackSystem'

const input = {
  x: 0, y: 0, bayCount: 3, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
  levels: 4, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
  uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
}

describe('rack parametric overrides', () => {
  it('assigns stable semantic identities independent of generated array positions', () => {
    const rack = createConventionalRack(input, 'rack-1')
    const beam = rack.parts.find(part => part.semanticKey === 'bay:2:level:3:beam:front')
    expect(beam).toBeDefined()
    expect(beam?.id).toBe('part:bay:2:level:3:beam:front')
    const resized = regenerateRackSystem({ ...rack, bayWidthMm: 3000 })
    expect(resized.parts.find(part => part.semanticKey === beam?.semanticKey)?.id).toBe(beam?.id)
  })

  it('preserves manual geometry and section edits when dimensions change', () => {
    const rack = createConventionalRack(input, 'rack-1')
    const key = 'bay:1:level:2:beam:front'
    const rackWithOverride = {
      ...rack,
      partOverrides: [{
        semanticKey: key,
        patch: {
          name: 'Larguero reforzado manual',
          x: 4321,
          width: 2510,
          sectionProfile: {
            shape: 'c-channel' as const, widthMm: 100, depthMm: 120,
            thicknessMm: 3, lipMm: 15, provenance: 'generic-illustrative' as const, manufacturer: null,
          },
        },
      }],
    }
    const regenerated = regenerateRackSystem({ ...rackWithOverride, bayWidthMm: 2900 })
    const beam = regenerated.parts.find(part => part.semanticKey === key)
    expect(beam?.name).toBe('Larguero reforzado manual')
    expect(beam?.x).toBe(4321)
    expect(beam?.width).toBe(2510)
    expect(beam?.sectionProfile?.shape).toBe('c-channel')
  })

  it('keeps overrides for a removed bay as explicit orphans and reapplies them if the bay returns', () => {
    const rack = createConventionalRack(input, 'rack-1')
    const key = 'bay:3:level:1:beam:rear'
    const withOverride = { ...rack, partOverrides: [{ semanticKey: key, patch: { x: 9876 } }] }
    const reduced = regenerateRackSystem({ ...withOverride, bayCount: 2 })
    expect(getOrphanedRackOverrideKeys(reduced)).toEqual([key])
    expect(reduced.partOverrides).toHaveLength(1)
    const expanded = regenerateRackSystem({ ...reduced, bayCount: 3 })
    expect(getOrphanedRackOverrideKeys(expanded)).toEqual([])
    expect(expanded.parts.find(part => part.semanticKey === key)?.x).toBe(9876)
  })

  it('does not recreate a component explicitly removed by the user', () => {
    const rack = createConventionalRack(input, 'rack-1')
    const key = 'bay:1:level:1:pallet:1'
    const suppressed = { ...rack, suppressedPartKeys: [key] }
    const regenerated = regenerateRackSystem(suppressed)
    expect(regenerated.parts.some(part => part.semanticKey === key)).toBe(false)
  })

  it('regenerates a rack without shifting its stored origin', () => {
    const rack = createConventionalRack(input, 'rack-origin')
    const regenerated = regenerateRackSystem(rack)
    expect(regenerated.bounds.x).toBe(rack.bounds.x)
    expect(regenerated.bounds.y).toBe(rack.bounds.y)
    expect(regenerated.parts.find(part => part.semanticKey === 'frame:1:upright:front')?.x).toBe(rack.parts.find(part => part.semanticKey === 'frame:1:upright:front')?.x)
  })

  it('migrates legacy manual edits when the generated part name still matches', () => {
    const rack = createConventionalRack(input, 'rack-1')
    const original = rack.parts.find(part => part.semanticKey === 'bay:1:level:1:beam:front')!
    const legacy = { ...rack, parts: rack.parts.map(part => part.id === original.id ? { ...part, semanticKey: undefined, x: part.x + 125, width: part.width - 50 } : { ...part, semanticKey: undefined }) }
    const regenerated = regenerateRackSystem(legacy)
    const migrated = regenerated.parts.find(part => part.semanticKey === original.semanticKey)
    expect(migrated?.x).toBe(original.x + 125)
    expect(migrated?.width).toBe(original.width - 50)
    expect(regenerated.partOverrides?.some(override => override.semanticKey === original.semanticKey)).toBe(true)
  })

  it('generates vertical frame zigzag bracing and retains real beam members', () => {
    const rack = createConventionalRack(input, 'rack-plan-bracing')
    const diagonals = rack.parts.filter(part => part.kind === 'diagonal' && part.name.startsWith('Diagonal bastidor'))
    const beams = rack.parts.filter(part => part.kind === 'beam')
    expect(diagonals).toHaveLength((input.bayCount + 1) * input.bracePanels)
    expect(beams).toHaveLength(input.bayCount * input.levels * 2)
    expect(diagonals.every(part => part.axis && part.axis.start.x === part.axis.end.x)).toBe(true)
    expect(diagonals.every(part => part.sectionProfile?.shape === 'c-channel')).toBe(true)
    expect(rack.parts.filter(part => part.kind === 'upright').every(part => part.sectionProfile?.shape === 'c-channel')).toBe(true)
    expect(rack.parts.filter(part => part.kind === 'beam').every(part => part.sectionProfile?.shape === 'rectangular-hollow')).toBe(true)
    expect(diagonals.every(part => part.axis && part.axis.start.y !== part.axis.end.y && part.axis.start.z < part.axis.end.z)).toBe(true)
    expect(diagonals[0].axis?.end.y).toBe(diagonals[1].axis?.start.y)
    expect(diagonals[0].axis?.end.z).toBe(diagonals[1].axis?.start.z)
  })

  it('generates a separate horizontal zigzag in plan across each bay', () => {
    const rack = createConventionalRack(input, 'rack-longitudinal-bracing')
    const diagonals = rack.parts.filter(part => part.kind === 'diagonal' && part.name.startsWith('Diagonal horizontal planta'))
    expect(diagonals).toHaveLength(input.bayCount)
    expect(diagonals.every(part => part.axis && part.axis.start.z === part.axis.end.z)).toBe(true)
    expect(diagonals.every(part => part.axis && part.axis.start.x !== part.axis.end.x && part.axis.start.y !== part.axis.end.y)).toBe(true)
    expect(diagonals[0].axis?.end.x).toBe(diagonals[1].axis?.start.x)
    expect(diagonals[0].axis?.end.y).toBe(diagonals[1].axis?.start.y)
  })

  it('creates upper and lower horizontal ties for every frame', () => {
    const rack = createConventionalRack(input, 'rack-frame-ties')
    const ties = rack.parts.filter(part => part.kind === 'horizontal')
    expect(ties).toHaveLength((input.bayCount + 1) * 2)
    expect(ties.every(part => part.sectionProfile?.shape === 'c-channel')).toBe(true)
    expect(ties.every(part => part.axis && part.axis.start.x === part.axis.end.x && part.axis.start.y !== part.axis.end.y && part.axis.start.z === part.axis.end.z)).toBe(true)
  })

})
