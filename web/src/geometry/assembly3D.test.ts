import { describe, expect, it } from 'vitest'
import type { RackSystem } from '../domain/model'
import { buildRackAssembly3D } from './assembly3D'
import { createConventionalRack } from '../domain/rackSystem'

const system: RackSystem = {
  id: 'rack-1', name: 'Rack', layerId: 'equipment', type: 'rackSystem',
  bounds: { x: 0, y: 0, width: 2400, height: 1100 },
  bayCount: 1, bayWidthMm: 2400, depthMm: 1000, heightMm: 6000,
  levels: 3, palletsPerLevel: 2, palletWidthMm: 1000, palletDepthMm: 1000,
  uprightWidthMm: 90, bracePanels: 3, includeAnchors: false, includeProtectors: false,
  parts: [
    { id: 'upright-1', name: 'Montante', kind: 'upright', x: 0, y: 0, z: 0, width: 90, depth: 90, height: 6000 },
    { id: 'diagonal-1', name: 'Diagonal', kind: 'diagonal', x: 0, y: 0, z: 0, width: 40, depth: 10, height: 1000,
      axis: { start: { x: 10, y: 20, z: 0 }, end: { x: 10, y: 520, z: 1000 } } },
  ],
}

describe('rack 3D assembly', () => {
  it('builds a stable assembly from the rack-system aggregate', () => {
    const assembly = buildRackAssembly3D(system)
    expect(assembly.systemId).toBe(system.id)
    expect(assembly.units).toBe('mm')
    expect(assembly.connectionCount).toBe(0)
    expect(assembly.components.map(part => part.partId)).toEqual(['upright-1', 'diagonal-1'])
    expect(assembly.bounds.min.x).toBeLessThanOrEqual(0)
    expect(assembly.bounds.max.z).toBeGreaterThanOrEqual(6000)
    expect(assembly.bounds.size.z).toBe(6000)
  })

  it('keeps legacy beam-to-upright references valid and rejects broken topology', () => {
    const beam = { id: 'beam-1', name: 'Larguero', kind: 'beam' as const, x: 0, y: 0, z: 1000, width: 2000, depth: 100, height: 120, connections: [
      { targetPartId: 'upright-1', role: 'beam-end-left' as const, family: 'generic-beam-to-upright' as const, manufacturerDetail: 'unspecified' as const },
    ] }
    const connected = buildRackAssembly3D({ ...system, parts: [...system.parts, beam] })
    expect(connected.connectionCount).toBe(1)
    expect(() => buildRackAssembly3D({ ...system, parts: [...system.parts, { ...beam, connections: [{ ...beam.connections[0], targetPartId: 'missing' }] }] })).toThrow(/missing connection target/)
    expect(() => buildRackAssembly3D({ ...system, parts: [...system.parts, { ...beam, connections: [{ ...beam.connections[0], targetPartId: 'diagonal-1' }] }] })).toThrow(/must target an upright/)
  })
  it('assembles a generated conventional rack with all beam-end references resolved', () => {
    const rack = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: false,
    }, 'generated-rack')
    const assembly = buildRackAssembly3D(rack)
    const beams = rack.parts.filter(part => part.kind === 'beam')
    expect(assembly.connectionCount).toBe(beams.length * 14)
    expect(assembly.components).toHaveLength(rack.parts.length)
    expect(rack.parts.filter(part => part.kind === 'connectorHook')).toHaveLength(beams.length * 6)
    expect(rack.parts.filter(part => part.kind === 'lockingPin')).toHaveLength(beams.length * 2)
  })

  it('includes extruded generic section wireframes in assembly bounds', () => {
    const profiled = { ...system.parts[0], sectionProfile: { shape: 'c-channel' as const, widthMm: 120, depthMm: 100, thicknessMm: 3, lipMm: 15, provenance: 'generic-illustrative' as const, manufacturer: null } }
    const assembly = buildRackAssembly3D({ ...system, parts: [profiled] })
    expect(assembly.bounds.min.x).toBeLessThan(0)
    expect(assembly.bounds.max.x).toBeGreaterThan(90)
    expect(assembly.bounds.size.z).toBe(6000)
  })


  it('includes exact accessory mesh extents in assembly bounds', () => {
    const plate = { id: 'plate', name: 'Placa', kind: 'basePlate' as const, x: -40, y: -30, z: 0, width: 120, depth: 100, height: 12 }
    const assembly = buildRackAssembly3D({ ...system, parts: [plate] })
    expect(assembly.bounds.min).toEqual({ x: -40, y: -30, z: 0 })
    expect(assembly.bounds.max).toEqual({ x: 80, y: 70, z: 12 })
  })

  it('rejects empty assemblies and duplicate part identifiers', () => {
    expect(() => buildRackAssembly3D({ ...system, parts: [] })).toThrow(/no parts/)
    expect(() => buildRackAssembly3D({ ...system, parts: [system.parts[0], system.parts[0]] })).toThrow(/Duplicate/)
  })
})
