import { describe, expect, it } from 'vitest'
import { buildRackAssembly3D } from '../geometry/assembly3D'
import {
  createCantileverRack,
  createDriveInRack,
  createPushBackRack,
  createPalletLiveRack,
  createMezzanineRack,
  regenerateRackSystem,
} from './rackSystem'

const baseInput = {
  x: 0, y: 0,
  bayCount: 2,
  bayWidthMm: 2700,
  depthMm: 1100,
  heightMm: 6000,
  levels: 3,
  palletsPerLevel: 2,
  palletWidthMm: 1200,
  palletDepthMm: 1000,
  uprightWidthMm: 90,
  bracePanels: 4,
  includeAnchors: true,
  includeProtectors: true,
}

describe('cantilever rack', () => {
  it('keeps arm overhangs in depth and not in row length', () => {
    const system = createCantileverRack({
      ...baseInput, columnCount: 3, columnSpacingMm: 2000, armLengthMm: 1200,
    }, 'test-cantilever')
    expect(system.bounds.width).toBe(4090)
    expect(system.bounds.height).toBe(3590)
    const arms = system.parts.filter(part => part.kind === 'cantileverArm')
    expect(arms.length).toBe(3 * baseInput.levels * 2 * 2)
    const minY = Math.min(...arms.map(part => part.y))
    const maxY = Math.max(...arms.map(part => part.y + part.depth))
    expect(minY).toBeLessThan(0)
    expect(maxY).toBeGreaterThan(baseInput.depthMm)
  })

  it('preserves cantilever origin and extents after regeneration', () => {
    const system = createCantileverRack({
      ...baseInput, columnCount: 3, columnSpacingMm: 2000, armLengthMm: 1200,
    }, 'test-cantilever')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.bounds).toEqual(system.bounds)
    expect(regenerated.parts.map(part => [part.semanticKey, part.x, part.y, part.z]))
      .toEqual(system.parts.map(part => [part.semanticKey, part.x, part.y, part.z]))
  })
})

describe('drive-in rack', () => {
  it('creates a drive-in rack with correct typology', () => {
    const system = createDriveInRack(baseInput, 'test-drivein')
    expect(system.typology).toBe('drive-in')
    expect(system.name).toBe('Sistema drive-in')
  })

  it('generates guide rails and rear-only beams', () => {
    const system = createDriveInRack(baseInput, 'test-drivein')
    const guideRails = system.parts.filter(p => p.name.includes('Guía drive-in'))
    const beams = system.parts.filter(p => p.kind === 'beam')
    const frontBeams = beams.filter(b => b.name.includes('frente'))
    const rearBeams = beams.filter(b => b.name.includes('fondo'))
    
    expect(guideRails.length).toBeGreaterThan(0)
    expect(frontBeams).toHaveLength(0) // Drive-in has no front beams
    expect(rearBeams.length).toBeGreaterThan(0)
  })

  it('regenerates correctly', () => {
    const system = createDriveInRack(baseInput, 'test-drivein')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('drive-in')
    expect(regenerated.parts.length).toBe(system.parts.length)
  })
})

describe('push-back rack', () => {
  it('creates a push-back rack with correct typology', () => {
    const system = createPushBackRack(baseInput, 'test-pushback')
    expect(system.typology).toBe('push-back')
    expect(system.name).toBe('Sistema push-back')
  })

  it('generates push-back rails and carts', () => {
    const system = createPushBackRack(baseInput, 'test-pushback')
    const rails = system.parts.filter(p => p.name.includes('Carril push-back'))
    const carts = system.parts.filter(p => p.name.includes('Carro push-back'))
    
    expect(rails.length).toBeGreaterThan(0)
    expect(carts.length).toBeGreaterThan(0)
    expect(rails.length).toBe(carts.length)
  })

  it('regenerates correctly', () => {
    const system = createPushBackRack(baseInput, 'test-pushback')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('push-back')
  })
})

describe('pallet-live rack', () => {
  it('creates a pallet-live rack with correct typology', () => {
    const system = createPalletLiveRack(baseInput, 'test-palletlive')
    expect(system.typology).toBe('pallet-live')
    expect(system.name).toBe('Sistema pallet live')
  })

  it('generates roller channels', () => {
    const system = createPalletLiveRack(baseInput, 'test-palletlive')
    const channels = system.parts.filter(p => p.name.includes('Canal de rodillos'))
    const pallets = system.parts.filter(p => p.kind === 'pallet')
    
    expect(channels.length).toBeGreaterThan(0)
    expect(pallets.length).toBeGreaterThan(0)
  })

  it('has inclined beams (front higher than rear)', () => {
    const system = createPalletLiveRack(baseInput, 'test-palletlive')
    const frontBeams = system.parts.filter(p => p.kind === 'beam' && p.name.includes('frente'))
    const rearBeams = system.parts.filter(p => p.kind === 'beam' && p.name.includes('fondo'))
    
    if (frontBeams.length > 0 && rearBeams.length > 0) {
      expect(frontBeams[0].z).toBeGreaterThan(rearBeams[0].z)
    }
  })

  it('regenerates correctly', () => {
    const system = createPalletLiveRack(baseInput, 'test-palletlive')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('pallet-live')
  })
})

describe('mezzanine rack', () => {
  it('creates a mezzanine rack with correct typology', () => {
    const system = createMezzanineRack(baseInput, 'test-mezzanine')
    expect(system.typology).toBe('mezzanine')
    expect(system.name).toBe('Entreplanta')
  })

  it('generates an independent mezzanine frame, deck, joists and guardrails', () => {
    const system = createMezzanineRack({
      ...baseInput, bayCount: 2, bayWidthMm: 4000, depthMm: 6000, heightMm: 3000,
      includeStair: false,
    }, 'test-mezzanine')
    const platform = system.parts.find(p => p.semanticKey === 'mezzanine:deck')
    const columns = system.parts.filter(p => p.name.startsWith('Pilar entreplanta'))
    const mainBeams = system.parts.filter(p => p.name.startsWith('Viga principal'))
    const joists = system.parts.filter(p => p.name.startsWith('Vigueta secundaria'))
    const railings = system.parts.filter(p => p.name.startsWith('Barandilla'))
    const braces = system.parts.filter(p => p.kind === 'diagonal' && p.name.includes('entreplanta'))
    const endBraces = system.parts.filter(p => p.kind === 'diagonal' && p.name.includes('Arriostramiento testero'))
    const rackPallets = system.parts.filter(p => p.kind === 'pallet')
    expect(platform).toBeDefined()
    expect(columns).toHaveLength(6)
    expect(mainBeams).toHaveLength(2)
    expect(joists.length).toBeGreaterThan(0)
    expect(railings.length).toBeGreaterThan(0)
    expect(braces).toHaveLength(8)
    expect(endBraces).toHaveLength(4)
    expect(rackPallets).toHaveLength(0)
  })

  it('adds a stair opening, treads and stringers when enabled', () => {
    const system = createMezzanineRack({ ...baseInput, includeStair: true }, 'test-mezzanine-stair')
    expect(system.parts.some(p => p.semanticKey === 'mezzanine:stair:tread:1')).toBe(true)
    expect(system.parts.filter(p => p.name.startsWith('Zanca escalera'))).toHaveLength(2)
    expect(system.parts.some(p => p.semanticKey === 'mezzanine:guard-rail:rear:1')).toBe(false)
  })

  it('keeps platform elevation stable and extends guardrails above it', () => {
    const system = createMezzanineRack({ ...baseInput, heightMm: 3000 }, 'test-mezzanine')
    expect(system.heightMm).toBe(3000)
    const top = Math.max(...system.parts.map(part => part.z + part.height))
    expect(top).toBe(3000 + (system.railingHeightMm ?? 1100))
  })

  it('builds valid 3D geometry for the full mezzanine assembly', () => {
    const system = createMezzanineRack({ ...baseInput, bayWidthMm: 4000, depthMm: 6000, heightMm: 3000 }, 'test-mezzanine-3d')
    const assembly = buildRackAssembly3D(system)
    expect(assembly.components).toHaveLength(system.parts.length)
    expect(assembly.bounds.min.y).toBeGreaterThan(-100)
    expect(assembly.bounds.max.z).toBeGreaterThan(3000)
  })

  it('regenerates correctly', () => {
    const system = createMezzanineRack(baseInput, 'test-mezzanine')
    const regenerated = regenerateRackSystem(system)
    expect(regenerated.typology).toBe('mezzanine')
    expect(regenerated.parts).toHaveLength(system.parts.length)
    expect(regenerated.bounds.height).toBe(system.bounds.height)
  })
})
