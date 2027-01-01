import { describe, expect, it } from 'vitest'
import {
  assessDamageEN15635,
  generateRatingPlateEN15635,
  generateRatingPlateContentEN15635,
  getBeamResidualLimits,
  DAMAGE_CODES,
  BIOMECHANICAL_LIMITS,
  DEFAULT_YIELD_STRENGTHS,
  NTP852_REQUIREMENTS,
  MANUFACTURER_SPECS,
} from './damageAssessmentEN15635'
import { createConventionalRack } from '../domain/rackSystem'

describe('EN 15635 damage assessment (compendium)', () => {
  function makeBeam() {
    return {
      id: 'part:beam-1',
      semanticKey: 'bay:1:level:1:beam:front',
      name: 'Larguero vano 1 nivel 1 frente',
      kind: 'beam' as const,
      x: 0, y: 0, z: 1500,
      width: 2700, depth: 100, height: 120,
    }
  }

  function makeUpright() {
    return {
      id: 'part:upright-1',
      semanticKey: 'frame:1:upright:front',
      name: 'Montante 1 frente',
      kind: 'upright' as const,
      x: 0, y: 0, z: 0,
      width: 90, depth: 90, height: 6000,
    }
  }

  it('calculates beam residual deformation limits', () => {
    const limits = getBeamResidualLimits(2700)
    expect(limits.nominalDeflectionMm).toBe(13.5) // 2700/200
    expect(limits.verticalMaxMm).toBeCloseTo(2.7) // 0.20 × 13.5
    expect(limits.lateralMaxMm).toBeCloseTo(6.75) // 0.50 × 13.5
  })

  it('assesses green level beam damage', () => {
    const beam = makeBeam()
    const assessment = assessDamageEN15635(beam, 2, 'DR', 2700)
    expect(assessment.level).toBe('verde')
    expect(assessment.requiresAction).toBe('vigilancia')
    expect(assessment.damageCode).toBe('DR')
  })

  it('assesses amber level beam damage', () => {
    const beam = makeBeam()
    const assessment = assessDamageEN15635(beam, 5, 'DR', 2700)
    expect(assessment.level).toBe('ambar')
    expect(assessment.requiresAction).toBe('actuacion-pronta')
    expect(assessment.actionDeadline).toBe('1 mes')
  })

  it('assesses red level beam damage', () => {
    const beam = makeBeam()
    const assessment = assessDamageEN15635(beam, 10, 'DR', 2700)
    expect(assessment.level).toBe('rojo')
    expect(assessment.requiresAction).toBe('descarga-inmediata')
  })

  it('assesses upright damage', () => {
    const upright = makeUpright()
    const assessment = assessDamageEN15635(upright, 5, 'DF')
    expect(assessment.level).toBe('ambar')
    expect(assessment.damageCode).toBe('DF')
  })

  it('has all damage codes defined', () => {
    expect(DAMAGE_CODES.DB).toContain('Doblado')
    expect(DAMAGE_CODES.DF).toContain('Deformación')
    expect(DAMAGE_CODES.FV).toContain('Verticalidad')
    expect(DAMAGE_CODES.DR).toContain('Residual')
  })
})

describe('Rating plate EN 15635', () => {
  it('generates rating plate with safety warnings', () => {
    const system = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
    const plate = generateRatingPlateEN15635(system, { maxLoadPerPalletKg: 750 })
    expect(plate.maxLoadPerPalletKg).toBe(750)
    expect(plate.maxLoadPerLevelKg).toBe(1500) // 2 × 750
    expect(plate.maxLoadPerBayKg).toBe(4500) // 1500 × 3
    expect(plate.safetyWarnings.length).toBe(6)
    expect(plate.safetyWarnings).toContain('PROHIBIDO trepar por la estructura')
  })

  it('generates rating plate content', () => {
    const system = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
    const plate = generateRatingPlateEN15635(system, { maxLoadPerPalletKg: 750 })
    const content = generateRatingPlateContentEN15635(plate)
    expect(content).toContain('PLACA DE CARACTERISTICAS')
    expect(content).toContain('750 kg')
    expect(content).toContain('AVISOS DE SEGURIDAD')
    expect(content).toContain('UNE-EN 15635:2010')
  })
})

describe('Compendium data', () => {
  it('has biomechanical limits per ISO/TR 12295', () => {
    expect(BIOMECHANICAL_LIMITS.mujeres.fuerzaInicialN).toBe(240)
    expect(BIOMECHANICAL_LIMITS.mujeres.fuerzaMantenidaN).toBe(150)
    expect(BIOMECHANICAL_LIMITS.hombres.fuerzaInicialN).toBe(360)
    expect(BIOMECHANICAL_LIMITS.hombres.fuerzaMantenidaN).toBe(250)
  })

  it('has default yield strengths per EN 15512', () => {
    expect(DEFAULT_YIELD_STRENGTHS.laminadoCalienteMPa).toBe(200)
    expect(DEFAULT_YIELD_STRENGTHS.conformadoFrioMPa).toBe(140)
  })

  it('has NTP 852 requirements', () => {
    expect(NTP852_REQUIREMENTS.uprightProtector.minHeightMm).toBe(400)
    expect(NTP852_REQUIREMENTS.uprightProtector.minEnergyAbsorptionNm).toBe(400)
    expect(NTP852_REQUIREMENTS.frameExtension.exteriorMm).toBe(500)
    expect(NTP852_REQUIREMENTS.safetyPinResistanceN).toBe(5000)
  })

  it('has manufacturer specifications', () => {
    expect(MANUFACTURER_SPECS.POLYPAL.uprights).toContain('MX 83')
    expect(MANUFACTURER_SPECS.POLYPAL.safetyPinResistanceN).toBe(5000)
    expect(MANUFACTURER_SPECS.RECORD.process).toBe('perfilado-en-frio-continuo')
    expect(MANUFACTURER_SPECS.MECALUX.qualityCertification).toBe('ISO 9001')
  })
})
