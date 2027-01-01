import type { RackSystem, Project } from '../domain/model'
import { getDefaultSpecification, validateSpecification } from './specificationUNE15629'
import { analyzeStructuralModelEN15512 } from './structuralAnalysisEN15512'
import { buildStructuralModelFromRack } from './structuralModel'
import { getRequiredValidations, isValidForUse, type LifecycleState } from './validationUNE58014'
import { NTP852_REQUIREMENTS, BIOMECHANICAL_LIMITS, MANUFACTURER_SPECS } from './damageAssessmentEN15635'

export type ReportSection = {
  title: string
  content: string
  standardReference?: string
}

export type TechnicalReport = {
  reportId: string
  projectName: string
  systemName: string
  systemId: string
  generatedDate: string
  sections: ReportSection[]
  disclaimer: string
}

/**
 * Generates a comprehensive technical report integrating all normative modules.
 * Combines UNE-EN 15629, UNE-EN 15512, UNE 58014, UNE-EN 15635, and NTP 852.
 */
export function generateTechnicalReport(
  system: RackSystem,
  project: Project,
  lifecycleState: LifecycleState = 'original',
): TechnicalReport {
  const sections: ReportSection[] = []
  const reportId = `REP-${system.id}-${Date.now()}`
  const generatedDate = new Date().toISOString().split('T')[0]
  
  // 1. Project Information
  sections.push({
    title: '1. INFORMACION DEL PROYECTO',
    content: [
      `Proyecto: ${project.name}`,
      `Sistema: ${system.name}`,
      `ID Sistema: ${system.id}`,
      `Tipología: ${system.typology ?? 'convencional'}`,
      `Fecha de generación: ${generatedDate}`,
      `Unidades: milímetros (mm)`,
    ].join('\n'),
  })
  
  // 2. Equipment Specification per UNE-EN 15629
  const spec = getDefaultSpecification(system)
  const specValidation = validateSpecification(spec)
  sections.push({
    title: '2. ESPECIFICACION DEL EQUIPO (UNE-EN 15629:2009)',
    standardReference: 'UNE-EN 15629:2009',
    content: [
      '2.1 SUELO:',
      `   Tipo: ${spec.floor.type}`,
      `   Resistencia: ${spec.floor.compressiveStrengthMPa ?? 'N/D'} MPa`,
      `   Espesor: ${spec.floor.thicknessMm ?? 'N/D'} mm`,
      `   Refuerzo: ${spec.floor.reinforcement ?? 'N/D'}`,
      '',
      '2.2 ANCLAJE:',
      `   Tipo: ${spec.anchoring.anchorType}`,
      `   Diametro: ${spec.anchoring.anchorDiameterMm} mm`,
      `   Empotramiento: ${spec.anchoring.anchorEmbedmentMm} mm`,
      `   Distancia al borde: ${spec.anchoring.edgeDistanceMm} mm`,
      '',
      '2.3 UNIDADES DE CARGA:',
      ...spec.loadUnits.map((u, i) => `   Unidad ${i + 1}: ${u.weightKg} kg (${u.widthMm}x${u.depthMm}x${u.heightMm} mm)`),
      '',
      '2.4 HOLGURAS:',
      `   Horizontal: ${spec.clearances.horizontalClearanceMm} mm`,
      `   Vertical: ${spec.clearances.verticalClearanceMm} mm`,
      `   Pasillo: ${spec.clearances.aisleWidthMm} mm`,
      '',
      '2.5 SEGURIDAD:',
      `   Topes posteriores: ${spec.safety.rearStops ? 'Si' : 'No'}`,
      `   Protectores perimetrales: ${spec.safety.perimeterProtectors ? 'Si' : 'No'}`,
      `   Salidas de emergencia: ${spec.safety.emergencyExits ? 'Si' : 'No'}`,
      '',
      '2.6 VIDA UTIL DE DISENO:',
      `   ${spec.designLifeYears} años (segun EN 15512)`,
      '',
      `Validacion de especificacion: ${specValidation.valid ? 'CONFORME' : 'CON OBSERVACIONES'}`,
      ...specValidation.issues.map(i => `   - ${i}`),
    ].join('\n'),
  })
  
  // 3. Structural Analysis per EN 15512
  const context = { projectId: project.id, projectRevision: 'current', units: 'mm' as const }
  const { model } = buildStructuralModelFromRack(system, context)
  const { result: analysisResult } = analyzeStructuralModelEN15512(model)
  const passChecks = analysisResult.checks.filter(c => c.status === 'pass').length
  const failChecks = analysisResult.checks.filter(c => c.status === 'fail').length
  const reviewChecks = analysisResult.checks.filter(c => c.status === 'review-required').length
  
  sections.push({
    title: '3. ANALISIS ESTRUCTURAL (UNE-EN 15512:2021+A1:2024)',
    standardReference: 'UNE-EN 15512:2021+A1:2024',
    content: [
      '3.1 MODALIDAD DE CALCULO:',
      `   Solver: ${analysisResult.solver}`,
      `   Version: ${analysisResult.solverVersion}`,
      `   Enfoque: Estados Limite (ELU/ELS) con coeficientes parciales`,
      '',
      '3.2 Coeficientes de seguridad parciales:',
      '   γG = 1.35 (cargas permanentes)',
      '   γQ = 1.50 (cargas variables)',
      '   γM0 = 1.00 (resistencia de seccion)',
      '',
      '3.3 RESULTS DO ANALYSIS:',
      `   Total de verificaciones: ${analysisResult.checks.length}`,
      `   Conformes (pass): ${passChecks}`,
      `   Requieren revision: ${reviewChecks}`,
      `   No conformes (fail): ${failChecks}`,
      '',
      '3.4 DETALLE DE VERIFICACIONES:',
      ...analysisResult.checks.slice(0, 15).map(c => [
        `   [${c.status === 'pass' ? 'OK' : c.status === 'fail' ? 'FALLO' : 'REVISION'}] ${c.title}`,
        `     Resultado: ${c.result.toFixed(2)} ${c.unit}${c.utilization !== undefined ? ` (utilización: ${(c.utilization * 100).toFixed(0)}%)` : ''}`,
      ].join('\n')),
      '',
      '3.5 ADVERTENCIAS:',
      ...analysisResult.warnings.map(w => `   - ${w}`),
    ].join('\n'),
  })
  
  // 4. Validation Status per UNE 58014
  // Sin registros reales de validación/inspección el estado es
  // "no evaluado": no debe presentarse un resultado negativo como si
  // fuera el estado real del equipo (auditoría 2027-01-01).
  const requiredValidations = getRequiredValidations(lifecycleState)
  const validityCheck = isValidForUse([], [], new Date().toISOString())
  const validationEvaluated = false
  
  sections.push({
    title: '4. VALIDACION DEL EQUIPO (UNE 58014:2025)',
    standardReference: 'UNE 58014:2025',
    content: [
      '4.1 ESTADO DEL CICLO DE VIDA:',
      `   Estado actual: ${lifecycleState}`,
      '',
      '4.2 VALIDACIONES REQUERIDAS:',
      ...requiredValidations.map(v => `   - ${v}`),
      '',
      '4.3 ESTADO DE VALIDACION:',
      ...(validationEvaluated
        ? [`   Valido para uso: ${validityCheck.valid ? 'SI' : 'NO'}`]
        : ['   Estado: NO EVALUADO (sin registros reales de validación e inspección aportados al informe)']),
      ...validityCheck.missingValidations.map(v => `   - Pendiente: ${v}`),
      ...validityCheck.missingInspections.map(i => `   - Pendiente: ${i}`),
      '',
      '4.4 INSPEccion REQUERIDA:',
      '   - Inspección visual: Periódica según evaluación de riesgos (PRSES)',
      '   - Inspección por experto:cada 12 meses (obligatoria si equipo > 1 año)',
    ].join('\n'),
  })
  
  // 5. Rating Plate per EN 15635
  // Sin una carga máxima admisible verificada aportada al informe no se
  // genera una placa con cifras: se indica que falta ese dato.
  sections.push({
    title: '5. PLACA DE CARACTERISTICAS (UNE-EN 15635:2010)',
    standardReference: 'UNE-EN 15635:2010',
    content: [
      'PLACA DE CARACTERISTICAS: NO GENERADA',
      '   Falta la carga máxima admisible verificada por palet (dato del',
      '   fabricante/proyecto). La placa no debe emitirse con valores',
      '   estimados o típicos; debe generarse desde los datos verificados.',
    ].join('\n'),
  })
  
  // 6. NTP 852 Safety Requirements
  sections.push({
    title: '6. REQUISITOS DE SEGURIDAD (NTP 852)',
    standardReference: 'NTP 852 / NTP 298',
    content: [
      '6.1 PROTECTORES DE PUNTAL:',
      `   Altura minima: ${NTP852_REQUIREMENTS.uprightProtector.minHeightMm} mm`,
      `   Absorcion de energia: ${NTP852_REQUIREMENTS.uprightProtector.minEnergyAbsorptionNm} Nm`,
      `   Zona de medicion: ${NTP852_REQUIREMENTS.uprightProtector.measurementHeightRangeMm.min}-${NTP852_REQUIREMENTS.uprightProtector.measurementHeightRangeMm.max} mm`,
      '',
      '6.2 PROLONGACION DE BASTIDORES:',
      `   Exterior: ${NTP852_REQUIREMENTS.frameExtension.exteriorMm} mm`,
      `   Interior: ${NTP852_REQUIREMENTS.frameExtension.interiorMm} mm`,
      '',
      '6.3 PASAJES PEATONALES:',
      `   Anchura minima: ${NTP852_REQUIREMENTS.pedestrianPassage.minWidthMm} mm`,
      '',
      '6.4 CLAVIJAS DE SEGURIDAD:',
      `   Resistencia minima: ${NTP852_REQUIREMENTS.safetyPinResistanceN} N (${NTP852_REQUIREMENTS.safetyPinResistanceN / 1000} kN)`,
      '',
      '6.5 PLACAS BASE:',
      `   Contacto con solera: ${NTP852_REQUIREMENTS.basePlateContact.minContactPercent}%`,
      `   Mortero de nivelacion: ${NTP852_REQUIREMENTS.basePlateContact.groutRequired ? 'Requerido' : 'Opcional'}`,
    ].join('\n'),
  })
  
  // 7. Biomechanical Limits
  sections.push({
    title: '7. LIMITES BIOMECANICOS (ISO/TR 12295)',
    standardReference: 'ISO/TR 12295 / Directiva 90/269/CEE',
    content: [
      '7.1 FUERZAS MAXIMAS PERMITIDAS:',
      `   Mujeres - Fuerza inicial: ${BIOMECHANICAL_LIMITS.mujeres.fuerzaInicialN} N`,
      `   Mujeres - Fuerza mantenida: ${BIOMECHANICAL_LIMITS.mujeres.fuerzaMantenidaN} N`,
      `   Hombres - Fuerza inicial: ${BIOMECHANICAL_LIMITS.hombres.fuerzaInicialN} N`,
      `   Hombres - Fuerza mantenida: ${BIOMECHANICAL_LIMITS.hombres.fuerzaMantenidaN} N`,
      '',
      '7.2 CONDICIONES OBLIGATORIAS:',
      ...BIOMECHANICAL_LIMITS._conditions.map((c, i) => `   ${i + 1}. ${c}`),
    ].join('\n'),
  })
  
  // 8. Manufacturer References
  sections.push({
    title: '8. REFERENCIAS DE FABRICANTES',
    content: [
      '8.1 POLYPAL:',
      `   Puntales: ${MANUFACTURER_SPECS.POLYPAL.uprights.join(', ')}`,
      `   Largueros: ${MANUFACTURER_SPECS.POLYPAL.beams.join(', ')}`,
      `   Espesores: ${MANUFACTURER_SPECS.POLYPAL.steelThicknessMm.join(', ')} mm`,
      `   Clavija de seguridad: ${MANUFACTURER_SPECS.POLYPAL.safetyPinResistanceN} N`,
      '',
      '8.2 RECORD:',
      `   Proceso: ${MANUFACTURER_SPECS.RECORD.process}`,
      `   Condiciones de garantia: ${MANUFACTURER_SPECS.RECORD.warrantyVoidConditions.length} condiciones restrictivas`,
      '',
      '8.3 MECALUX:',
      `   Certificacion: ${MANUFACTURER_SPECS.MECALUX.qualityCertification}`,
      `   Sistemas: ${MANUFACTURER_SPECS.MECALUX.systems.join(', ')}`,
    ].join('\n'),
  })
  
  const disclaimer = [
    '=== AVISO LEGAL ===',
    'Este informe es un documento tecnico orientativo generado automaticamente.',
    'No constituye certificado, aprobacion normativa ni validacion oficial.',
    'Los resultados deben ser validados por persona competente segun UNE 58014.',
    'La inspeccion tecnica debe ser realizada por organismo competente segun ISO/IEC 17020.',
    'RES no accreditation cumplimiento normativo ni certifica la estructura.',
  ].join('\n')
  
  return {
    reportId,
    projectName: project.name,
    systemName: system.name,
    systemId: system.id,
    generatedDate,
    sections,
    disclaimer,
  }
}

/**
 * Converts a technical report to formatted text.
 */
export function reportToText(report: TechnicalReport): string {
  const lines: string[] = [
    '========================================',
    'INFORME TECNICO DE EQUIPO DE ALMACENAJE',
    '========================================',
    `Informe: ${report.reportId}`,
    `Proyecto: ${report.projectName}`,
    `Sistema: ${report.systemName}`,
    `Fecha: ${report.generatedDate}`,
    '',
  ]
  
  for (const section of report.sections) {
    lines.push(section.title)
    lines.push('-'.repeat(section.title.length))
    if (section.standardReference) {
      lines.push(`Norma: ${section.standardReference}`)
    }
    lines.push('')
    lines.push(section.content)
    lines.push('')
  }
  
  lines.push(report.disclaimer)
  return lines.join('\n')
}

/**
 * Generates and downloads a technical report.
 */
export function downloadTechnicalReport(system: RackSystem, project: Project): void {
  const report = generateTechnicalReport(system, project)
  const content = reportToText(report)
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${system.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-informe-tecnico.txt`
  anchor.click()
  URL.revokeObjectURL(url)
}
