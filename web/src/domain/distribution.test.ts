import { describe, expect, it } from 'vitest'
import { distributeEntities, alignEntities, createRackRow, type DistributionRule } from './distribution'
import { createProject, type RackSystem } from './model'
import { createConventionalRack } from './rackSystem'

describe('distribution', () => {
  function makeRack(id: string, x: number, y: number): RackSystem {
    const system = createConventionalRack({
      x, y, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, id)
    system.name = `Rack ${id}`
    return system
  }

  it('distributes entities horizontally with fixed spacing', () => {
    const project = createProject()
    const rack1 = makeRack('r1', 0, 0)
    const rack2 = makeRack('r2', 5000, 0)
    const rack3 = makeRack('r3', 12000, 0)
    project.entities = [rack1, rack2, rack3]
    
    const rule: DistributionRule = { axis: 'horizontal', spacingMm: 1000, align: 'center' }
    const result = distributeEntities(project.entities, ['r1', 'r2', 'r3'], rule)
    
    expect(result.movedCount).toBe(2)
    const movedRack2 = result.entities.find(e => e.id === 'r2') as RackSystem
    const movedRack3 = result.entities.find(e => e.id === 'r3') as RackSystem
    
    // rack1 stays at x=0, rack2 should be at rack1.width + spacing, rack3 after rack2
    expect(movedRack2.bounds.x).toBeGreaterThan(0)
    expect(movedRack3.bounds.x).toBeGreaterThan(movedRack2.bounds.x)
  })

  it('distributes entities vertically', () => {
    const project = createProject()
    const rack1 = makeRack('r1', 0, 0)
    const rack2 = makeRack('r2', 0, 5000)
    project.entities = [rack1, rack2]
    
    const rule: DistributionRule = { axis: 'vertical', spacingMm: 500, align: 'center' }
    const result = distributeEntities(project.entities, ['r1', 'r2'], rule)
    
    expect(result.movedCount).toBe(1)
    const movedRack2 = result.entities.find(e => e.id === 'r2') as RackSystem
    expect(movedRack2.bounds.y).toBeGreaterThan(0)
  })

  it('aligns entities to minimum edge', () => {
    const project = createProject()
    const rack1 = makeRack('r1', 1000, 0)
    const rack2 = makeRack('r2', 3000, 500)
    const rack3 = makeRack('r3', 5000, 1000)
    project.entities = [rack1, rack2, rack3]
    
    const result = alignEntities(project.entities, ['r1', 'r2', 'r3'], 'vertical', 'min')
    
    expect(result.movedCount).toBe(2)
    const aligned = result.entities.filter(e => e.type === 'rackSystem') as RackSystem[]
    const minY = Math.min(...aligned.map(r => r.bounds.y))
    expect(aligned.every(r => r.bounds.y === minY)).toBe(true)
  })

  it('aligns entities to center', () => {
    const project = createProject()
    const rack1 = makeRack('r1', 0, 0)
    const rack2 = makeRack('r2', 3000, 2000)
    project.entities = [rack1, rack2]
    
    const result = alignEntities(project.entities, ['r1', 'r2'], 'horizontal', 'center')
    
    const aligned = result.entities.filter(e => e.type === 'rackSystem') as RackSystem[]
    const center1 = aligned[0].bounds.x + aligned[0].bounds.width / 2
    const center2 = aligned[1].bounds.x + aligned[1].bounds.width / 2
    expect(Math.abs(center1 - center2)).toBeLessThan(0.001)
  })

  it('creates a row of rack systems', () => {
    const base = makeRack('base', 0, 0)
    const row = createRackRow(base, 3, 1000, 0, 0, () => crypto.randomUUID())
    
    expect(row).toHaveLength(3)
    expect(row[0].bounds.x).toBe(0)
    expect(row[1].bounds.x).toBeGreaterThan(row[0].bounds.x)
    expect(row[2].bounds.x).toBeGreaterThan(row[1].bounds.x)
    expect(row[0].id).not.toBe(row[1].id)
  })
})
