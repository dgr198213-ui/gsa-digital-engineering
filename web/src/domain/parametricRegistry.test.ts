import { describe, expect, it } from 'vitest'
import { listTypologies, getTypology, validateTypologyValues, getDefaultValues, TYPOLOGY_REGISTRY } from './parametricRegistry'

describe('parametricRegistry', () => {
  it('lists all available typologies', () => {
    const typologies = listTypologies()
    expect(typologies.length).toBeGreaterThanOrEqual(2)
    expect(typologies.some(t => t.id === 'conventional')).toBe(true)
    expect(typologies.some(t => t.id === 'cantilever')).toBe(true)
  })

  it('retrieves a typology by id', () => {
    const conventional = getTypology('conventional')
    expect(conventional.id).toBe('conventional')
    expect(conventional.name).toBe('Convencional')
    expect(conventional.parameters.length).toBeGreaterThan(0)
  })

  it('validates conventional rack parameters correctly', () => {
    const validValues = {
      bayCount: 3,
      bayWidthMm: 2700,
      depthMm: 1100,
      heightMm: 6000,
      levels: 4,
      palletsPerLevel: 2,
      palletWidthMm: 1200,
      palletDepthMm: 1000,
      uprightWidthMm: 90,
      bracePanels: 10,
      includeAnchors: true,
      includeProtectors: true,
    }
    const issues = validateTypologyValues('conventional', validValues)
    expect(issues).toHaveLength(0)
  })

  it('detects invalid conventional rack parameters', () => {
    const invalidValues = {
      bayCount: 0, // below min
      bayWidthMm: 100, // below min
      depthMm: 1100,
      heightMm: 6000,
      levels: 4,
      palletsPerLevel: 2,
      palletWidthMm: 5000, // too wide for slot
      palletDepthMm: 1000,
      uprightWidthMm: 90,
      bracePanels: 10,
      includeAnchors: true,
      includeProtectors: true,
    }
    const issues = validateTypologyValues('conventional', invalidValues)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues.some(i => i.field === 'bayCount')).toBe(true)
    expect(issues.some(i => i.field === 'bayWidthMm')).toBe(true)
  })

  it('validates cantilever rack parameters', () => {
    const validValues = {
      armCount: 2,
      armLengthMm: 1200,
      columnCount: 3,
      columnSpacingMm: 2000,
      depthMm: 900,
      heightMm: 6000,
      levels: 4,
      uprightWidthMm: 120,
    }
    const issues = validateTypologyValues('cantilever', validValues)
    expect(issues).toHaveLength(0)
  })

  it('uses a dedicated mezzanine parameter set and validates its geometry', () => {
    const values = getDefaultValues('mezzanine')
    expect(values.bayWidthMm).toBe(4000)
    expect(values.includeStair).toBe(true)
    expect(validateTypologyValues('mezzanine', values)).toHaveLength(0)
    const invalid = { ...values, includeStair: 'yes' }
    expect(validateTypologyValues('mezzanine', invalid).some(issue => issue.field === 'includeStair')).toBe(true)
    const excessiveJoistSpacing = { ...values, bayCount: 1, bayWidthMm: 1000, joistSpacingMm: 2000 }
    expect(validateTypologyValues('mezzanine', excessiveJoistSpacing).some(issue => issue.code === 'MEZZANINE_JOIST_SPACING_EXCEEDS_LENGTH')).toBe(true)
  })

  it('returns default values for a typology', () => {
    const defaults = getDefaultValues('conventional')
    expect(defaults.bayCount).toBe(3)
    expect(defaults.bayWidthMm).toBe(2700)
    expect(defaults.includeAnchors).toBe(true)
  })

  it('has all typologies registered', () => {
    expect(TYPOLOGY_REGISTRY.conventional).toBeDefined()
    expect(TYPOLOGY_REGISTRY.cantilever).toBeDefined()
    expect(TYPOLOGY_REGISTRY['drive-in']).toBeDefined()
    expect(TYPOLOGY_REGISTRY['push-back']).toBeDefined()
    expect(TYPOLOGY_REGISTRY['pallet-live']).toBeDefined()
    expect(TYPOLOGY_REGISTRY.mezzanine).toBeDefined()
  })
})
