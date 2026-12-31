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

/**
 * Partial safety factors per EN 15512 / EN 1990
 */
export const PARTIAL_FACTORS = {
  // Action factors (ULS)
  gammaG: 1.35, // Permanent actions (unfavourable)
  gammaQ: 1.50, // Variable actions (unfavourable)
  // Material factors
  gammaM0: 1.00, // Cross-section resistance
  gammaM1: 1.00, // Member stability
  // Combination factors
  psi0: 0.7, // Combination value for variable actions
  psi1: 0.7, // Frequent value
  psi2: 0.0, // Quasi-permanent value
} as const

/**
 * Material properties per EN 15512 section 7.1
 */
export const STEEL_PROPERTIES = {
  S275: { fy: 275, fu: 430, E: 210000 },
  S355: { fy: 355, fu: 510, E: 210000 },
} as const

type BeamResult = {
  maxMomentNm: number
  maxShearN: number
  maxDeflectionMm: number
  maxStressMPa: number
}

/**
 * Simplified analysis for a simply supported beam under uniform load.
 * Per EN 15512 section 10.2 (beam design).
 */
function analyzeSimplySupportedBeam(
  lengthMm: number,
  loadNPerMm: number,
  sectionInertiaMm4: number,
  sectionModulusMm3: number,
  elasticModulusMPa: number,
): BeamResult {
  const L = lengthMm
  const w = loadNPerMm
  
  // Max moment: w*L²/8 (simply supported, UDL)
  const maxMomentNm = (w * L * L / 8) / 1000
  
  // Max shear: w*L/2
  const maxShearN = w * L / 2
  
  // Max deflection: 5*w*L⁴/(384*E*I)
  const maxDeflectionMm = (5 * w * Math.pow(L, 4)) / (384 * elasticModulusMPa * sectionInertiaMm4)
  
  // Max stress: M/W
  const maxStressMPa = (maxMomentNm * 1000) / sectionModulusMm3
  
  return { maxMomentNm, maxShearN, maxDeflectionMm, maxStressMPa }
}

/**
 * Column analysis per EN 15512 section 10.1.3 (compression members).
 * Includes buckling resistance.
 */
function analyzeColumn(
  heightMm: number,
  axialLoadN: number,
  sectionAreaMm2: number,
  sectionInertiaMm4: number,
  elasticModulusMPa: number,
): { axialStressMPa: number; bucklingLoadN: number; slenderness: number; bucklingUtilization: number } {
  const L = heightMm
  const A = sectionAreaMm2
  const I = sectionInertiaMm4
  const E = elasticModulusMPa
  const axialStressMPa = axialLoadN / A
  
  // Euler buckling load (pinned-pinned, simplified)
  const bucklingLoadN = (Math.PI * Math.PI * E * I) / (L * L)
  
  // Slenderness
  const radiusOfGyration = Math.sqrt(I / A)
  const slenderness = L / radiusOfGyration
  
  // Buckling utilization (simplified, no reduction factor)
  const bucklingUtilization = axialLoadN / bucklingLoadN
  
  return { axialStressMPa, bucklingLoadN, slenderness, bucklingUtilization }
}

/**
 * Builds ULS load combination per EN 15512 section 6.4.2.
 * ULS: γG·G + γQ·Q
 */
export function buildULSCombination(
  permanentLoadN: number,
  variableLoadN: number,
): number {
  return PARTIAL_FACTORS.gammaG * permanentLoadN + PARTIAL_FACTORS.gammaQ * variableLoadN
}

/**
 * Builds SLS load combination per EN 15512 section 6.4.3.
 * SLS characteristic: G + Q
 * SLS frequent: G + ψ1·Q
 */
export function buildSLSCombination(
  permanentLoadN: number,
  variableLoadN: number,
  frequent = false,
): number {
  if (frequent) {
    return permanentLoadN + PARTIAL_FACTORS.psi1 * variableLoadN
  }
  return permanentLoadN + variableLoadN
}

/**
 * Analysis aligned with UNE-EN 15512:2021+A1:2024.
 * Uses limit state design with partial safety factors.
 */
export function analyzeStructuralModelEN15512(model: StructuralModel): {
  result: StructuralAnalysisResult
  issues: AnalysisIssue[]
} {
  const issues: AnalysisIssue[] = []
  const displacements: Record<string, Vec3> = {}
  const reactions: Record<string, Vec3> = {}
  const checks: StructuralCheck[] = []
  const warnings: string[] = [
    'Análisis según UNE-EN 15512:2021+A1:2024 (principios simplificados).',
    'No incluye efectos de segundo orden completos ni imperfeciones.',
    'No es un análisis por elementos finitos completo.',
    'Los resultados son orientativos y no sustituyen cálculo estructural validado por persona competente.',
  ]
  
  const E = STEEL_MATERIAL.elasticModulusMPa
  const fy = STEEL_MATERIAL.yieldStrengthMPa
  const A = GENERIC_SECTION.areaMm2
  const I = GENERIC_SECTION.inertiaMm4
  const W = GENERIC_SECTION.sectionModulusMm3
  
  // Separate permanent and variable loads
  const permanentActions = model.actions.filter(a => a.source.includes('Peso propio'))
  const variableActions = model.actions.filter(a => a.kind === 'point' && a.values.fz < 0)
  
  const permanentLoad = permanentActions.reduce((sum, a) => {
    const w = a.values.w as number
    return sum + Math.abs(w)
  }, 0)
  const variableLoad = variableActions.reduce((sum, a) => sum + Math.abs(a.values.fz as number), 0)
  
  // Build combinations
  const ulsLoad = buildULSCombination(permanentLoad, variableLoad)
  const slsLoad = buildSLSCombination(permanentLoad, variableLoad)
  
  warnings.push(`Carga ULS (con coeficientes parciales): ${(ulsLoad / 1000).toFixed(1)} kN`)
  warnings.push(`Carga SLS (característica): ${(slsLoad / 1000).toFixed(1)} kN`)
  
  // Analyze beam elements with ULS loads
  const beamElements = model.elements.filter(e => e.kind === 'beam')
  const loadPerBeamULS = ulsLoad / Math.max(1, beamElements.length)
  
  for (const element of beamElements) {
    const startNode = model.nodes.find(n => n.id === element.startNodeId)
    const endNode = model.nodes.find(n => n.id === element.endNodeId)
    if (!startNode || !endNode) continue
    
    const lengthMm = Math.hypot(
      endNode.position.x - startNode.position.x,
      endNode.position.y - startNode.position.y,
      endNode.position.z - startNode.position.z,
    )
    
    const w = loadPerBeamULS / lengthMm
    const beamResult = analyzeSimplySupportedBeam(lengthMm, w, I, W, E)
    
    // ULS stress check per EN 15512 section 10.1.4
    const designStress = beamResult.maxStressMPa / PARTIAL_FACTORS.gammaM0
    const utilization = designStress / fy
    checks.push({
      id: `check:beam:${element.id}:uls-stress`,
      title: `ELU: Tensión en larguero ${element.id} (EN 15512 §10.1.4)`,
      standardReference: 'UNE-EN 15512:2021+A1:2024',
      equation: 'σEd = MEd/W ≤ fy/γM0',
      inputs: { MEd: beamResult.maxMomentNm, W: W, fy: fy, 'γM0': PARTIAL_FACTORS.gammaM0 },
      result: designStress,
      unit: 'MPa',
      utilization,
      status: utilization <= 1 ? 'pass' : utilization <= 1.1 ? 'review-required' : 'fail',
    })
    
    // SLS deflection check per EN 15512 (typical limit L/200)
    const slsBeamResult = analyzeSimplySupportedBeam(lengthMm, slsLoad / Math.max(1, beamElements.length) / lengthMm, I, W, E)
    const deflectionLimit = lengthMm / 200
    const deflectionUtilization = slsBeamResult.maxDeflectionMm / deflectionLimit
    checks.push({
      id: `check:beam:${element.id}:sls-deflection`,
      title: `ELS: Flecha en larguero ${element.id} (EN 15512)`,
      standardReference: 'UNE-EN 15512:2021+A1:2024',
      equation: 'δ ≤ L/200',
      inputs: { 'δ': slsBeamResult.maxDeflectionMm, 'L/200': deflectionLimit },
      result: slsBeamResult.maxDeflectionMm,
      unit: 'mm',
      utilization: deflectionUtilization,
      status: deflectionUtilization <= 1 ? 'pass' : 'review-required',
    })
    
    // Record displacement
    const midX = (startNode.position.x + endNode.position.x) / 2
    const midY = (startNode.position.y + endNode.position.y) / 2
    const midZ = (startNode.position.z + endNode.position.z) / 2
    displacements[`midspan:${element.id}`] = { x: midX, y: midY, z: midZ - slsBeamResult.maxDeflectionMm }
  }
  
  // Analyze column elements with ULS loads
  const columnElements = model.elements.filter(e => e.kind === 'column')
  const loadPerColumnULS = ulsLoad / Math.max(1, columnElements.length)
  
  for (const element of columnElements) {
    const startNode = model.nodes.find(n => n.id === element.startNodeId)
    const endNode = model.nodes.find(n => n.id === element.endNodeId)
    if (!startNode || !endNode) continue
    
    const heightMm = Math.abs(endNode.position.z - startNode.position.z)
    const columnResult = analyzeColumn(heightMm, loadPerColumnULS, A, I, E)
    
    // ULS axial stress check
    const designAxialStress = columnResult.axialStressMPa / PARTIAL_FACTORS.gammaM0
    const stressUtilization = designAxialStress / fy
    checks.push({
      id: `check:column:${element.id}:uls-stress`,
      title: `ELU: Tensión axial en montante ${element.id} (EN 15512 §10.1.3)`,
      standardReference: 'UNE-EN 15512:2021+A1:2024',
      equation: 'σEd = NEd/A ≤ fy/γM0',
      inputs: { NEd: loadPerColumnULS, A: A, fy: fy, 'γM0': PARTIAL_FACTORS.gammaM0 },
      result: designAxialStress,
      unit: 'MPa',
      utilization: stressUtilization,
      status: stressUtilization <= 1 ? 'pass' : 'review-required',
    })
    
    // Buckling check per EN 15512 section 10.1.3
    const bucklingUtilization = columnResult.bucklingUtilization
    checks.push({
      id: `check:column:${element.id}:buckling`,
      title: `ELU: Pandeo en montante ${element.id} (EN 15512 §10.1.3)`,
      standardReference: 'UNE-EN 15512:2021+A1:2024',
      equation: 'NEd ≤ Ncr (Euler simplificado)',
      inputs: { NEd: loadPerColumnULS, Ncr: columnResult.bucklingLoadN },
      result: columnResult.bucklingLoadN,
      unit: 'N',
      utilization: bucklingUtilization,
      status: bucklingUtilization <= 1 ? 'pass' : 'fail',
    })
    
    // Slenderness check
    const slendernessLimit = 250
    checks.push({
      id: `check:column:${element.id}:slenderness`,
      title: `Esbeltez en montante ${element.id}`,
      standardReference: 'UNE-EN 15512:2021+A1:2024',
      equation: 'λ ≤ 250',
      inputs: { 'λ': columnResult.slenderness, 'límite': slendernessLimit },
      result: columnResult.slenderness,
      unit: 'adimensional',
      utilization: columnResult.slenderness / slendernessLimit,
      status: columnResult.slenderness <= slendernessLimit ? 'pass' : 'review-required',
    })
    
    reactions[`base:${element.id}`] = { x: 0, y: 0, z: loadPerColumnULS }
  }
  
  const result: StructuralAnalysisResult = {
    modelId: model.id,
    solver: 'en15512-simplified',
    solverVersion: '0.2.0',
    displacements,
    reactions,
    checks,
    assumptions: [...model.assumptions, ...warnings],
    warnings,
  }
  
  return { result, issues }
}

/**
 * Verifies analysis results and summarizes.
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
      message: `${failedChecks.length} verificación(es) ELU fallida(s). Revisa el diseño según EN 15512.`,
      severity: 'error',
    })
  }
  if (reviewChecks.length > 0) {
    issues.push({
      code: 'CHECKS_REVIEW_REQUIRED',
      message: `${reviewChecks.length} verificación(es) requieren revisión por persona competente.`,
      severity: 'warning',
    })
  }
  
  return { checks: analysis.checks, issues }
}
