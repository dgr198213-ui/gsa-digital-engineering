import { describe, expect, it } from 'vitest'
import { buildStructuralModelFromRack } from './structuralModel'
import { analyzeStructuralModel, verifyStructuralAnalysis } from './structuralAnalysis'
import { createConventionalRack } from '../domain/rackSystem'

describe('structural engine', () => {
  const context = { projectId: 'test-project', projectRevision: 'rev-1', units: 'mm' as const }

  function makeRack() {
    return createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
  }

  it('builds a structural model from a rack system', () => {
    const system = makeRack()
    const { model, issues } = buildStructuralModelFromRack(system, context)
    
    expect(model.id).toBe('model:test-rack')
    expect(model.nodes.length).toBeGreaterThan(0)
    expect(model.elements.length).toBeGreaterThan(0)
    expect(model.actions.length).toBeGreaterThan(0)
    expect(model.combinations.length).toBe(2) // ULS and SLS
    expect(model.assumptions.length).toBeGreaterThan(0)
    expect(issues.length).toBe(0)
  })

  it('creates nodes for frames and beams', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    
    const frameBaseNodes = model.nodes.filter(n => n.id.includes('base'))
    const frameTopNodes = model.nodes.filter(n => n.id.includes('top'))
    const beamNodes = model.nodes.filter(n => n.id.includes(':level:'))
    
    expect(frameBaseNodes.length).toBeGreaterThan(0)
    expect(frameTopNodes.length).toBeGreaterThan(0)
    expect(beamNodes.length).toBeGreaterThan(0)
  })

  it('creates column and beam elements', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    
    const columns = model.elements.filter(e => e.kind === 'column')
    const beams = model.elements.filter(e => e.kind === 'beam')
    
    expect(columns.length).toBeGreaterThan(0)
    expect(beams.length).toBeGreaterThan(0)
  })

  it('applies pallet loads as actions', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    
    const palletActions = model.actions.filter(a => a.kind === 'point' && a.values.fz < 0)
    expect(palletActions.length).toBeGreaterThan(0)
    
    // Each pallet action should have negative fz (gravity)
    for (const action of palletActions) {
      expect(action.values.fz).toBeLessThan(0)
    }
  })

  it('analyzes the structural model', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result, issues } = analyzeStructuralModel(model)
    
    expect(result.modelId).toBe(model.id)
    expect(result.solver).toBe('simplified-classical-beam')
    expect(result.checks.length).toBeGreaterThan(0)
    expect(result.warnings.length).toBeGreaterThan(0)
    expect(issues.length).toBe(0)
  })

  it('performs stress checks on beams', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModel(model)
    
    const beamStressChecks = result.checks.filter(c => c.title.includes('Tensión en larguero'))
    expect(beamStressChecks.length).toBeGreaterThan(0)
    
    for (const check of beamStressChecks) {
      expect(check.unit).toBe('MPa')
      expect(check.result).toBeGreaterThan(0)
      expect(['pass', 'review-required', 'fail']).toContain(check.status)
    }
  })

  it('performs buckling checks on columns', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModel(model)
    
    const bucklingChecks = result.checks.filter(c => c.title.includes('Pandeo'))
    expect(bucklingChecks.length).toBeGreaterThan(0)
    
    for (const check of bucklingChecks) {
      expect(check.unit).toBe('N')
      expect(check.result).toBeGreaterThan(0)
    }
  })

  it('verifies analysis results', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModel(model)
    const { checks, issues } = verifyStructuralAnalysis(result)
    
    expect(checks.length).toBe(result.checks.length)
    // Should have some issues or be clean depending on results
    expect(Array.isArray(issues)).toBe(true)
  })

  it('includes proper assumptions and warnings', () => {
    const system = makeRack()
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModel(model)
    
    expect(model.assumptions.length).toBeGreaterThan(0)
    expect(result.warnings.length).toBeGreaterThan(0)
    expect(result.assumptions).toEqual(model.assumptions)
  })
})
