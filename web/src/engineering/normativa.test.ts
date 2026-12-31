import { describe, expect, it } from 'vitest'
import {
  buildULSCombination,
  buildSLSCombination,
  analyzeStructuralModelEN15512,
  PARTIAL_FACTORS,
} from './structuralAnalysisEN15512'
import {
  getRequiredValidations,
  isValidForUse,
  generateCertificateContent,
  generateInspectionReport,
  type ValidationRecord,
  type InspectionRecord,
} from './validationUNE58014'
import { buildStructuralModelFromRack } from './structuralModel'
import { createConventionalRack } from '../domain/rackSystem'

describe('EN 15512 structural analysis', () => {
  const context = { projectId: 'test', projectRevision: 'rev', units: 'mm' as const }

  function makeRack() {
    return createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
  }

  it('builds ULS combination with partial factors', () => {
    const uls = buildULSCombination(1000, 2000)
    expect(uls).toBe(PARTIAL_FACTORS.gammaG * 1000 + PARTIAL_FACTORS.gammaQ * 2000)
    expect(uls).toBe(1.35 * 1000 + 1.50 * 2000)
  })

  it('builds SLS combination', () => {
    const sls = buildSLSCombination(1000, 2000)
    expect(sls).toBe(3000)
    const slsFrequent = buildSLSCombination(1000, 2000, true)
    expect(slsFrequent).toBe(1000 + PARTIAL_FACTORS.psi1 * 2000)
  })

  it('analyzes model per EN 15512', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result, issues } = analyzeStructuralModelEN15512(model)
    
    expect(result.solver).toBe('en15512-simplified')
    expect(result.checks.length).toBeGreaterThan(0)
    expect(result.warnings.length).toBeGreaterThan(0)
    expect(issues.length).toBe(0)
  })

  it('performs ULS stress checks', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModelEN15512(model)
    
    const ulsChecks = result.checks.filter(c => c.title.includes('ELU'))
    expect(ulsChecks.length).toBeGreaterThan(0)
    
    for (const check of ulsChecks) {
      expect(check.standardReference).toContain('EN 15512')
    }
  })

  it('performs SLS deflection checks', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModelEN15512(model)
    
    const slsChecks = result.checks.filter(c => c.title.includes('ELS'))
    expect(slsChecks.length).toBeGreaterThan(0)
  })
})

describe('UNE 58014 validation', () => {
  it('determines required validations for original state', () => {
    const required = getRequiredValidations('original')
    expect(required).toContain('uso')
    expect(required).not.toContain('estatica')
  })

  it('determines required validations for environment change', () => {
    const required = getRequiredValidations('cambio-entorno')
    expect(required).toContain('estatica')
    expect(required).toContain('montaje')
    expect(required).toContain('documental')
    expect(required).toContain('uso')
  })

  it('checks validity for use with all validations', () => {
    const records: ValidationRecord[] = [
      { id: '1', systemId: 'sys1', validationType: 'estatica', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '2', systemId: 'sys1', validationType: 'montaje', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '3', systemId: 'sys1', validationType: 'documental', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '4', systemId: 'sys1', validationType: 'uso', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
    ]
    const inspections: InspectionRecord[] = []
    const result = isValidForUse(records, inspections, new Date().toISOString())
    expect(result.valid).toBe(true)
    expect(result.missingValidations).toHaveLength(0)
  })

  it('detects missing validations', () => {
    const records: ValidationRecord[] = [
      { id: '1', systemId: 'sys1', validationType: 'estatica', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
    ]
    const result = isValidForUse(records, [], new Date().toISOString())
    expect(result.valid).toBe(false)
    expect(result.missingValidations).toContain('montaje')
    expect(result.missingValidations).toContain('documental')
    expect(result.missingValidations).toContain('uso')
  })

  it('requires expert inspection for equipment > 1 year old', () => {
    const records: ValidationRecord[] = [
      { id: '1', systemId: 'sys1', validationType: 'estatica', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '2', systemId: 'sys1', validationType: 'montaje', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '3', systemId: 'sys1', validationType: 'documental', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
      { id: '4', systemId: 'sys1', validationType: 'uso', status: 'validada', validator: { id: 'v1', name: 'Validator', type: 'persona-competente', qualifications: [] } },
    ]
    const twoYearsAgo = new Date(Date.now() - 2 * 365.25 * 24 * 60 * 60 * 1000).toISOString()
    const result = isValidForUse(records, [], twoYearsAgo)
    expect(result.valid).toBe(false)
    expect(result.missingInspections.length).toBeGreaterThan(0)
  })

  it('generates certificate content', () => {
    const system = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
    const record: ValidationRecord = {
      id: '1', systemId: 'test-rack', validationType: 'uso', status: 'validada',
      validator: { id: 'v1', name: 'Juan Perez', type: 'persona-competente', qualifications: ['Ingeniero'] },
      issueDate: '2024-01-01',
    }
    const content = generateCertificateContent(record, system)
    expect(content).toContain('CERTIFICADO DE VALIDACIÓN')
    expect(content).toContain('Juan Perez')
    expect(content).toContain('test-rack')
  })

  it('generates inspection report', () => {
    const system = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
    const record: InspectionRecord = {
      id: '1', systemId: 'test-rack', inspectionType: 'experto',
      inspector: { id: 'v1', name: 'Inspector', type: 'persona-competente', qualifications: [] },
      inspectionDate: '2024-01-01',
      nextInspectionDate: '2025-01-01',
      findings: ['Daño leve en montante'],
      recommendations: ['Reparar montante'],
      status: 'completada',
    }
    const report = generateInspectionReport(record, system)
    expect(report).toContain('INFORME DE INSPECCIÓN')
    expect(report).toContain('Daño leve en montante')
    expect(report).toContain('Reparar montante')
  })
})
