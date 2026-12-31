import { describe, expect, it } from 'vitest'
import { rackSystemToSTL, rackSystemToBinarySTL, partGeometryToSTL, partGeometryToBinarySTL, rackSystemToPartSTLs } from './stlExport'
import { createConventionalRack } from '../domain/rackSystem'
import { rackPartToGeometry3D } from './rackPart3D'

describe('stlExport', () => {
  function makeRack() {
    return createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
  }

  it('exports a rack system as valid ASCII STL', () => {
    const system = makeRack()
    const stl = rackSystemToSTL(system)
    
    expect(stl).toContain('solid rack_assembly')
    expect(stl).toContain('endsolid rack_assembly')
    expect(stl).toContain('facet normal')
    expect(stl).toContain('vertex')
    expect(stl.split('facet normal').length - 1).toBeGreaterThan(0)
  })

  it('exports a rack system as binary STL', () => {
    const system = makeRack()
    const binary = rackSystemToBinarySTL(system)
    
    expect(binary).toBeInstanceOf(Uint8Array)
    expect(binary.length).toBeGreaterThan(84) // header + triangle count
    
    // Check header
    const header = new TextDecoder().decode(binary.slice(0, 40))
    expect(header).toContain('RES Rack Engineering Studio')
    
    // Check triangle count (little-endian uint32 at offset 80)
    const view = new DataView(binary.buffer)
    const triangleCount = view.getUint32(80, true)
    expect(triangleCount).toBeGreaterThan(0)
    
    // Expected file size: 84 + triangleCount * 50
    expect(binary.length).toBe(84 + triangleCount * 50)
  })

  it('exports a single part geometry as ASCII STL', () => {
    const system = makeRack()
    const upright = system.parts.find(p => p.kind === 'upright')
    expect(upright).toBeDefined()
    
    const geometry = rackPartToGeometry3D(upright!)
    const stl = partGeometryToSTL(geometry)
    
    expect(stl).not.toBeNull()
    expect(stl).toContain('solid')
    expect(stl).toContain('endsolid')
  })

  it('exports a single part geometry as binary STL', () => {
    const system = makeRack()
    const upright = system.parts.find(p => p.kind === 'upright')
    expect(upright).toBeDefined()
    
    const geometry = rackPartToGeometry3D(upright!)
    const binary = partGeometryToBinarySTL(geometry)
    
    expect(binary).not.toBeNull()
    expect(binary).toBeInstanceOf(Uint8Array)
    expect(binary!.length).toBeGreaterThan(84)
  })

  it('returns null for parts without solid mesh', () => {
    expect(partGeometryToSTL({})).toBeNull()
    expect(partGeometryToBinarySTL({})).toBeNull()
  })

  it('exports all parts as individual STL files', () => {
    const system = makeRack()
    const partStls = rackSystemToPartSTLs(system)
    
    expect(partStls.size).toBeGreaterThan(0)
    for (const [partId, stl] of partStls) {
      expect(stl).toContain('solid')
      expect(stl).toContain('endsolid')
      expect(partId).toBeTruthy()
    }
  })
})
