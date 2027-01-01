import { describe, expect, it } from 'vitest'
import type { Project, RackSystem } from '../domain/model'
import { createConventionalRack } from '../domain/rackSystem'
import { buildInstallationScene } from './installationScene'

function makeRack(id: string, x: number, y: number): RackSystem {
  return createConventionalRack({
    x, y, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
    levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
    uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: false,
  }, id)
}

function makeProject(entities: Project['entities']): Project {
  return {
    schemaVersion: 1,
    id: 'project-1',
    name: 'Test',
    units: 'mm',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    layers: [
      { id: 'building', name: 'Edificio', visible: true, locked: false },
      { id: 'equipment', name: 'Equipamiento', visible: true, locked: false },
      { id: 'hidden-layer', name: 'Oculta', visible: false, locked: false },
    ],
    entities,
  }
}

describe('installation scene (digital twin phase 2)', () => {
  it('places every rack system at its plan position', () => {
    const rackA = makeRack('rack-a', 10000, 5000)
    const rackB = makeRack('rack-b', 30000, 5000)
    const scene = buildInstallationScene(makeProject([rackA, rackB]))

    expect(scene.units).toBe('mm')
    expect(scene.stats.rackSystemCount).toBe(2)
    expect(scene.stats.partCount).toBeGreaterThan(0)
    expect(scene.stats.solidCount).toBe(scene.solids.length)
    expect(scene.stats.triangleCount).toBeGreaterThan(0)

    const solidsA = scene.solids.filter(s => s.entityId === 'rack-a')
    const solidsB = scene.solids.filter(s => s.entityId === 'rack-b')
    expect(solidsA.length).toBeGreaterThan(0)
    expect(solidsB.length).toBeGreaterThan(0)
    // The second system sits 20 m to the east of the first in plan.
    const minAx = Math.min(...solidsA.map(s => s.bounds.min.x))
    const minBx = Math.min(...solidsB.map(s => s.bounds.min.x))
    expect(minBx - minAx).toBeCloseTo(20000, 0)
    expect(scene.bounds.size.x).toBeGreaterThan(20000)
    expect(scene.bounds.max.z).toBeGreaterThanOrEqual(6000)
  })

  it('marks solids of the selected entity and skips hidden layers', () => {
    const rack = makeRack('rack-sel', 0, 0)
    const hidden = { ...makeRack('rack-hidden', 50000, 0), layerId: 'hidden-layer' }
    const wall = {
      id: 'wall-1', name: 'Muro', layerId: 'building', type: 'wall' as const,
      start: { x: 0, y: -2000 }, end: { x: 20000, y: -2000 }, thickness: 200,
    }
    const scene = buildInstallationScene(makeProject([rack, hidden, wall]), { selectedEntityId: 'rack-sel' })

    expect(scene.solids.some(s => s.entityId === 'rack-hidden')).toBe(false)
    expect(scene.solids.filter(s => s.entityId === 'rack-sel').every(s => s.selected)).toBe(true)
    const wallSolid = scene.solids.find(s => s.entityId === 'wall-1')
    expect(wallSolid?.kind).toBe('wall')
    expect(wallSolid?.selected).toBe(false)
    expect(wallSolid?.bounds.max.z).toBeGreaterThan(0)
  })

  it('returns an empty scene for a project without entities', () => {
    const scene = buildInstallationScene(makeProject([]))
    expect(scene.solids).toEqual([])
    expect(scene.stats).toMatchObject({ rackSystemCount: 0, partCount: 0, solidCount: 0, triangleCount: 0 })
    expect(scene.bounds.size).toEqual({ x: 0, y: 0, z: 0 })
  })
})
