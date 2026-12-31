import type {
  StructuralModel,
  StructuralAnalysisResult,
  StructuralCheck,
  Vec3,
} from '../engines/contracts'
import { STEEL_MATERIAL, GENERIC_SECTION } from './structuralModel'

export type AnalysisIssue = {
  code: string
  message: string
  severity: 'info' | 'warning' | 'error'
}

type BeamResult = {
  maxMomentNm: number
  maxShearN: number
  maxDeflectionMm: number
  maxStressMPa: number
}

/**
 * Simplified analysis for a simply supported beam under uniform load.
 * Uses classical beam formulas. For preliminary estimation only.
 */
function analyzeSimplySupportedBeam(
  lengthMm: number,
  loadNPerMm: number,
  sectionInertiaMm4: number,
  sectionModulusMm3: number,
  elasticModulusMPa: number,
): BeamResult {
  const L = lengthMm
  const w = loadNPerMm // N/mm
  
  // Max moment: w*L²/8
  const maxMomentNm = (w * L * L / 8) / 1000 // N·mm to N·m
  
  // Max shear: w*L/2
  const maxShearN = w * L / 2
  
  // Max deflection: 5*w*L⁴/(384*E*I)
  const maxDeflectionMm = (5 * w * Math.pow(L, 4)) / (384 * elasticModulusMPa * sectionInertiaMm4)
  
  // Max stress: M/W
  const maxStressMPa = (maxMomentNm * 1000) / sectionModulusMm3 // N·m to N·mm, then / W
  
  return { maxMomentNm, maxShearN, maxDeflectionMm, maxStressMPa }
}

/**
 * Simplified analysis for a cantilever column under axial load.
 */
function analyzeColumn(
  heightMm: number,
  axialLoadN: number,
  sectionAreaMm2: number,
  sectionInertiaMm4: number,
  elasticModulusMPa: number,
): { axialStressMPa: number; bucklingLoadN: number; slenderness: number } {
  const L = heightMm
  const A = sectionAreaMm2
  const I = sectionInertiaMm4
  const E = elasticModulusMPa
  
  // Axial stress
  const axialStressMPa = axialLoadN / A
  
  // Euler buckling load (simplified, pinned-pinned)
  const bucklingLoadN = (Math.PI * Math.PI * E * I) / (L * L)
  
  // Slenderness ratio (simplified)
  const radiusOfGyration = Math.sqrt(I / A)
  const slenderness = L / radiusOfGyration
  
  return { axialStressMPa, bucklingLoadN, slenderness }
}

/**
 * Performs simplified structural analysis on a rack model.
 * Uses classical beam and column formulas. NOT a full FEM solver.
 * Results are for preliminary estimation only.
 */
export function analyzeStructuralModel(model: StructuralModel): {
  result: StructuralAnalysisResult
  issues: AnalysisIssue[]
} {
  const issues: AnalysisIssue[] = []
  const displacements: Record<string, Vec3> = {}
  const reactions: Record<string, Vec3> = {}
  const checks: StructuralCheck[] = []
  const warnings: string[] = []
  
  warnings.push('Análisis simplificado basado en fórmulas clásicas de vigas y columnas.')
  warnings.push('No es un análisis por elementos finitos completo.')
  warnings.push('Los resultados son orientativos y no sustituyen cálculo estructural validado.')
  
  const E = STEEL_MATERIAL.elasticModulusMPa
  const fy = STEEL_MATERIAL.yieldStrengthMPa
  const A = GENERIC_SECTION.areaMm2
  const I = GENERIC_SECTION.inertiaMm4
  const W = GENERIC_SECTION.sectionModulusMm3
  
  // Analyze beam elements
  for (const element of model.elements.filter(e => e.kind === 'beam')) {
    const startNode = model.nodes.find(n => n.id === element.startNodeId)
    const endNode = model.nodes.find(n => n.id === element.endNodeId)
    if (!startNode || !endNode) continue
    
    const lengthMm = Math.hypot(
      endNode.position.x - startNode.position.x,
      endNode.position.y - startNode.position.y,
      endNode.position.z - startNode.position.z,
    )
    
    // Estimate distributed load from pallet actions
    const palletActions = model.actions.filter(a => a.kind === 'point' && a.values.fz < 0)
    const totalPalletLoad = palletActions.reduce((sum, a) => sum + Math.abs(a.values.fz as number), 0)
    const loadPerBeam = totalPalletLoad / Math.max(1, model.elements.filter(e => e.kind === 'beam').length)
    const w = loadPerBeam / lengthMm // N/mm
    
    const beamResult = analyzeSimplySupportedBeam(lengthMm, w, I, W, E)
    
    // Check stress against yield strength
    const utilization = beamResult.maxStressMPa / fy
    checks.push({
      id: `check:beam:${element.id}:stress`,
      title: `Tensión en larguero ${element.id}`,
      standardReference: 'EN 1993-1-1 (orientativo)',
      equation: 'σ = M/W ≤ fy/γM0',
      inputs: { M: beamResult.maxMomentNm, W: W, fy: fy },
      result: beamResult.maxStressMPa,
      unit: 'MPa',
      utilization,
      status: utilization <= 1 ? 'pass' : utilization <= 1.2 ? 'review-required' : 'fail',
    })
    
    // Check deflection (span/200 is a common limit)
    const deflectionLimit = lengthMm / 200
    const deflectionUtilization = beamResult.maxDeflectionMm / deflectionLimit
    checks.push({
      id: `check:beam:${element.id}:deflection`,
      title: `Flecha en larguero ${element.id}`,
      standardReference: 'EN 1993-1-1 (orientativo)',
      equation: 'δ ≤ L/200',
      inputs: { δ: beamResult.maxDeflectionMm, 'L/200': deflectionLimit },
      result: beamResult.maxDeflectionMm,
      unit: 'mm',
      utilization: deflectionUtilization,
      status: deflectionUtilization <= 1 ? 'pass' : 'review-required',
    })
    
    // Record displacement at midspan
    const midX = (startNode.position.x + endNode.position.x) / 2
    const midY = (startNode.position.y + endNode.position.y) / 2
    const midZ = (startNode.position.z + endNode.position.z) / 2
    displacements[`midspan:${element.id}`] = { x: midX, y: midY, z: midZ - beamResult.maxDeflectionMm }
  }
  
  // Analyze column elements
  for (const element of model.elements.filter(e => e.kind === 'column')) {
    const startNode = model.nodes.find(n => n.id === element.startNodeId)
    const endNode = model.nodes.find(n => n.id === element.endNodeId)
    if (!startNode || !endNode) continue
    
    const heightMm = Math.abs(endNode.position.z - startNode.position.z)
    
    // Estimate axial load (self-weight + pallet loads above)
    const totalLoad = model.actions
      .filter(a => a.kind === 'point' && a.values.fz < 0)
      .reduce((sum, a) => sum + Math.abs(a.values.fz as number), 0)
    const axialLoadPerColumn = totalLoad / Math.max(1, model.elements.filter(e => e.kind === 'column').length)
    
    const columnResult = analyzeColumn(heightMm, axialLoadPerColumn, A, I, E)
    
    // Check axial stress
    const stressUtilization = columnResult.axialStressMPa / fy
    checks.push({
      id: `check:column:${element.id}:stress`,
      title: `Tensión axial en montante ${element.id}`,
      standardReference: 'EN 1993-1-1 (orientativo)',
      equation: 'σ = N/A ≤ fy/γM0',
      inputs: { N: axialLoadPerColumn, A: A, fy: fy },
      result: columnResult.axialStressMPa,
      unit: 'MPa',
      utilization: stressUtilization,
      status: stressUtilization <= 1 ? 'pass' : 'review-required',
    })
    
    // Check buckling
    const bucklingUtilization = axialLoadPerColumn / columnResult.bucklingLoadN
    checks.push({
      id: `check:column:${element.id}:buckling`,
      title: `Pandeo en montante ${element.id}`,
      standardReference: 'EN 1993-1-1 (orientativo)',
      equation: 'N ≤ Ncr (Euler)',
      inputs: { N: axialLoadPerColumn, Ncr: columnResult.bucklingLoadN },
      result: columnResult.bucklingLoadN,
      unit: 'N',
      utilization: bucklingUtilization,
      status: bucklingUtilization <= 1 ? 'pass' : 'fail',
    })
    
    // Check slenderness
    const slendernessLimit = 250 // Common limit
    checks.push({
      id: `check:column:${element.id}:slenderness`,
      title: `Esbeltez en montante ${element.id}`,
      standardReference: 'EN 1993-1-1 (orientativo)',
      equation: 'λ ≤ 250',
      inputs: { 'λ': columnResult.slenderness, 'límite': slendernessLimit },
      result: columnResult.slenderness,
      unit: 'adimensional',
      utilization: columnResult.slenderness / slendernessLimit,
      status: columnResult.slenderness <= slendernessLimit ? 'pass' : 'review-required',
    })
    
    // Record reactions at base
    reactions[`base:${element.id}`] = {
      x: 0,
      y: 0,
      z: axialLoadPerColumn,
    }
  }
  
  const result: StructuralAnalysisResult = {
    modelId: model.id,
    solver: 'simplified-classical-beam',
    solverVersion: '0.1.0',
    displacements,
    reactions,
    checks,
    assumptions: model.assumptions,
    warnings,
  }
  
  return { result, issues }
}

/**
 * Verifies structural checks and summarizes results.
 */
export function verifyStructuralAnalysis(
  analysis: StructuralAnalysisResult,
): { checks: readonly StructuralCheck[]; issues: AnalysisIssue[] } {
  const issues: AnalysisIssue[] = []
  const failedChecks = analysis.checks.filter(c => c.status === 'fail')
  const reviewChecks = analysis.checks.filter(c => c.status === 'review-required')
  
  if (failedChecks.length > 0) {
    issues.push({
      code: 'CHECKS_FAILED',
      message: `${failedChecks.length} verificación(es) fallida(s). Revisa el diseño.`,
      severity: 'error',
    })
  }
  if (reviewChecks.length > 0) {
    issues.push({
      code: 'CHECKS_REVIEW_REQUIRED',
      message: `${reviewChecks.length} verificación(es) requieren revisión.`,
      severity: 'warning',
    })
  }
  
  return { checks: analysis.checks, issues }
}
