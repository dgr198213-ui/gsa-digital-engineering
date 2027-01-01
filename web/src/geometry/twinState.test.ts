import { describe, expect, it } from 'vitest'
import type { DamageObservation, Project, RackSystem } from '../domain/model'
import { createConventionalRack } from '../domain/rackSystem'
import { compareTwinStates, computeSystemTwinState, computeTwinState } from './twinState'

function makeRack(id = 'rack-1'): RackSystem {
  return createConventionalRack({
    x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
    levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
    uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: false,
  }, id)
}

function makeProject(entities: Project['entities']): Project {
  return {
    schemaVersion: 1, id: 'p1', name: 'Test', units: 'mm',
    createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
    layers: [{ id: 'equipment', name: 'Equipamiento', visible: true, locked: false }],
    entities,
  }
}

function observation(part: RackSystem['parts'][number], overrides: Partial<DamageObservation> = {}): DamageObservation {
  return {
    id: `obs-${part.id}`,
    partId: part.id,
    partSemanticKey: part.semanticKey,
    partKind: part.kind,
    damageCode: 'DF',
    measurementMm: 2,
    description: 'Deformación observada',
    inspectorName: 'Inspector de prueba',
    detectedDate: '2026-12-15',
    status: 'abierto',
    ...overrides,
  }
}

describe('twin live state (phase 3)', () => {
  it('reports no-data honestly when there are no observations', () => {
    const rack = makeRack()
    const state = computeTwinState(makeProject([rack]))
    expect(state.totals.openObservations).toBe(0)
    expect(state.totals.redParts + state.totals.amberParts + state.totals.greenParts).toBe(0)
    expect(state.bySystem.get(rack.id)?.worstLevel).toBeNull()
    expect(state.byPartKey.size).toBe(0)
  })

  it('derives EN 15635 levels per damaged part and the worst level per system', () => {
    const rack = makeRack()
    const upright = rack.parts.find(p => p.kind === 'upright')!
    const beam = rack.parts.find(p => p.kind === 'beam')!
    // Upright limits: <=3mm verde, <=10mm ámbar, >10mm rojo.
    // Beam (2700mm): vertical max ~2.7mm verde, lateral max ~6.75mm ámbar.
    rack.damageObservations = [
      observation(upright, { measurementMm: 12 }),
      observation(beam, { measurementMm: 5 }),
      observation(rack.parts.find(p => p.kind === 'diagonal')!, { id: 'obs-repaired', measurementMm: 50, status: 'reparado' }),
    ]
    const { system, parts } = computeSystemTwinState(rack)
    expect(system.worstLevel).toBe('rojo')
    expect(system.openDamageCount).toBe(2)
    expect(system.repairedCount).toBe(1)
    expect(parts).toHaveLength(2)
    expect(parts.find(p => p.partId === upright.id)?.level).toBe('rojo')
    expect(parts.find(p => p.partId === beam.id)?.level).toBe('ambar')

    const state = computeTwinState(makeProject([rack]))
    expect(state.totals.redParts).toBe(1)
    expect(state.totals.amberParts).toBe(1)
    expect(state.byPartKey.get(`${rack.id}:${upright.id}`)?.level).toBe('rojo')
    expect(state.bySemanticKey.get(`${rack.id}:${upright.semanticKey}`)?.partId).toBe(upright.id)
  })

  it('computes occupancy from generated pallet parts and flags overdue inspections', () => {
    const rack = makeRack()
    rack.inspections = [{
      id: 'insp-1', systemId: rack.id, inspectionType: 'experto', inspectorName: 'Experto',
      inspectionDate: '2025-01-10', nextInspectionDate: '2026-01-10', findings: [], status: 'completada',
    }]
    const now = new Date('2026-06-01T00:00:00.000Z')
    const { system } = computeSystemTwinState(rack, now)
    expect(system.palletPositions).toBe(2 * 3 * 2)
    expect(system.occupiedPositions).toBe(rack.parts.filter(p => p.kind === 'pallet').length)
    expect(system.occupancyRatio).not.toBeNull()
    expect(system.inspectionOverdue).toBe(true)
    expect(system.lastInspectionDate).toBe('2025-01-10')
  })

  it('compares two scenarios system by system', () => {
    const before = makeRack('rack-1')
    const after = makeRack('rack-1')
    const extra = makeRack('rack-2')
    const upright = after.parts.find(p => p.kind === 'upright')!
    after.damageObservations = [observation(upright, { measurementMm: 12 })]

    const a = computeTwinState(makeProject([before]))
    const b = computeTwinState(makeProject([after, extra]))
    const comparison = compareTwinStates(a, b)
    expect(comparison.systemsOnlyInB).toEqual(['rack-2'])
    expect(comparison.common).toHaveLength(1)
    expect(comparison.common[0].damageDelta).toBe(1)
    expect(comparison.common[0].worstLevelA).toBeNull()
    expect(comparison.common[0].worstLevelB).toBe('rojo')
    expect(comparison.totalsB.openObservations).toBe(1)
  })
})
