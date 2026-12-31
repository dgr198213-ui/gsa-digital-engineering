import type { RackSystem } from '../domain/model'

export type ValidationType = 'estatica' | 'montaje' | 'documental' | 'uso'

export type InspectionType = 'visual' | 'experto'

export type ValidationStatus = 'pendiente' | 'en-curso' | 'validada' | 'rechazada'

export type LifecycleState =
  | 'original'
  | 'cambio-unidad-carga'
  | 'cambio-entorno'
  | 'cambio-configuracion-niveles'
  | 'cambio-ampliacion'
  | 'cambio-ubicacion'
  | 'reemplazo-componentes-no-identicos'
  | 'reemplazo-componentes-identicos'
  | 'reparacion-componentes'
  | 'adicion-eliminacion-componentes'
  | 'combinacion'

export type Validator = {
  id: string
  name: string
  type: 'proveedor' | 'persona-competente'
  inspectionBodyType?: 'A' | 'B' | 'C' // per ISO/IEC 17020
  qualifications: string[]
  signatureDate?: string
}

export type ValidationRecord = {
  id: string
  systemId: string
  validationType: ValidationType
  status: ValidationStatus
  validator: Validator
  issueDate?: string
  expiryDate?: string
  certificateNumber?: string
  notes?: string
}

export type InspectionRecord = {
  id: string
  systemId: string
  inspectionType: InspectionType
  inspector: Validator
  inspectionDate: string
  nextInspectionDate: string
  findings: string[]
  recommendations: string[]
  status: 'completada' | 'pendiente'
}

export type DamageRecord = {
  id: string
  systemId: string
  partId?: string
  description: string
  severity: 'leve' | 'moderado' | 'grave'
  detectedDate: string
  repairedDate?: string
  repairDescription?: string
  status: 'abierto' | 'en-reparacion' | 'reparado'
}

export type StorageEquipmentValidation = {
  systemId: string
  lifecycleState: LifecycleState
  validationRecords: ValidationRecord[]
  inspectionRecords: InspectionRecord[]
  damageRecords: DamageRecord[]
  lastValidationDate?: string
  nextInspectionDue?: string
  isValidForUse: boolean
}

const LIFECYCLE_STATE_LABELS: Record<LifecycleState, string> = {
  original: 'Estado original o inicial',
  'cambio-unidad-carga': 'Cambio de unidad de carga',
  'cambio-entorno': 'Cambio del entorno del sistema',
  'cambio-configuracion-niveles': 'Cambio de configuración de niveles',
  'cambio-ampliacion': 'Ampliación o reducción de módulos',
  'cambio-ubicacion': 'Cambio de ubicación',
  'reemplazo-componentes-no-identicos': 'Reemplazo de componentes no idénticos',
  'reemplazo-componentes-identicos': 'Reemplazo de componentes idénticos',
  'reparacion-componentes': 'Reparación de componentes dañados',
  'adicion-eliminacion-componentes': 'Adición o eliminación de componentes',
  combinacion: 'Combinación de varias situaciones',
}

/**
 * Determines required validations per UNE 58014 Table 1
 * based on lifecycle state.
 */
export function getRequiredValidations(state: LifecycleState): ValidationType[] {
  const requirements: Record<LifecycleState, ValidationType[]> = {
    original: ['uso'],
    'cambio-unidad-carga': ['estatica', 'documental', 'uso'],
    'cambio-entorno': ['estatica', 'montaje', 'documental', 'uso'],
    'cambio-configuracion-niveles': ['estatica', 'montaje', 'documental', 'uso'],
    'cambio-ampliacion': ['estatica', 'montaje', 'documental', 'uso'],
    'cambio-ubicacion': ['montaje', 'documental', 'uso'],
    'reemplazo-componentes-no-identicos': ['estatica', 'montaje', 'documental', 'uso'],
    'reemplazo-componentes-identicos': ['montaje', 'documental', 'uso'],
    'reparacion-componentes': ['estatica', 'montaje', 'documental', 'uso'],
    'adicion-eliminacion-componentes': ['estatica', 'montaje', 'documental', 'uso'],
    combinacion: ['montaje', 'documental', 'uso'], // Plus partial requirements
  }
  return requirements[state]
}

/**
 * Checks if equipment is valid for use per UNE 58014.
 * Requires: estatica + montaje + documental + uso validations.
 * If equipment > 1 year old, also requires expert inspection.
 */
export function isValidForUse(
  validationRecords: ValidationRecord[],
  inspectionRecords: InspectionRecord[],
  installationDate: string,
): { valid: boolean; missingValidations: ValidationType[]; missingInspections: string[] } {
  const now = new Date()
  const installDate = new Date(installationDate)
  const ageInYears = (now.getTime() - installDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000)
  
  const validatedTypes = new Set(
    validationRecords
      .filter(r => r.status === 'validada')
      .map(r => r.validationType)
  )
  
  const required: ValidationType[] = ['estatica', 'montaje', 'documental', 'uso']
  const missingValidations = required.filter(v => !validatedTypes.has(v))
  
  const missingInspections: string[] = []
  
  // If equipment > 1 year old, requires expert inspection
  if (ageInYears > 1) {
    const recentExpertInspection = inspectionRecords.some(r =>
      r.inspectionType === 'experto' &&
      r.status === 'completada' &&
      (now.getTime() - new Date(r.inspectionDate).getTime()) < 365.25 * 24 * 60 * 60 * 1000
    )
    if (!recentExpertInspection) {
      missingInspections.push('Inspección por experto (requerida para equipos > 1 año)')
    }
  }
  
  return {
    valid: missingValidations.length === 0 && missingInspections.length === 0,
    missingValidations,
    missingInspections,
  }
}

/**
 * Generates certificate content per UNE 58014 Annex B.1
 */
export function generateCertificateContent(
  record: ValidationRecord,
  system: RackSystem,
): string {
  const lines = [
    'CERTIFICADO DE VALIDACIÓN',
    '======================',
    '',
    `1. Quién certifica: ${record.validator.name} (${record.validator.type})`,
    `2. Qué certifica: Validación ${record.validationType}`,
    `3. A quién se certifica: Usuario del equipo de almacenaje`,
    `4. Qué se certifica: ${system.name} (ID: ${system.id})`,
    `5. Ámbito: Equipo de almacenaje completo`,
    `6. Características: ${system.bayCount} vanos, ${system.levels} niveles, ${system.heightMm} mm altura`,
    `7. Fecha de certificación: ${record.issueDate ?? 'Pendiente'}`,
    `8. Firma: ${record.validator.name}`,
    `9. Anexo: Cualificación del validador`,
    '',
    '---',
    'Este certificado no constituye aprobación normativa ni certificación oficial.',
    'Debe ser emitido y firmado por persona competente según UNE 58014.',
  ]
  return lines.join('\n')
}

/**
 * Generates inspection report content per UNE 58014 Annex B.3
 */
export function generateInspectionReport(
  record: InspectionRecord,
  system: RackSystem,
): string {
  const lines = [
    'INFORME DE INSPECCIÓN',
    '=====================',
    '',
    `1. Objetivos: Inspección ${record.inspectionType} de equipo de almacenaje`,
    `2. Alcance: ${system.name} (ID: ${system.id})`,
    `3. Cliente: Usuario del almacén`,
    `4. Equipo inspector: ${record.inspector.name}`,
    `5. Fecha: ${record.inspectionDate}`,
    `6. Criteria: UNE-EN 15635, UNE 58018`,
    `7. Hallazgos:`,
    ...record.findings.map((f, i) => `   ${i + 1}. ${f}`),
    `8. Conclusiones: ${record.findings.length > 0 ? 'Ver hallazgos' : 'Sin hallazgos'}`,
    `9. Recomendaciones:`,
    ...record.recommendations.map((r, i) => `   ${i + 1}. ${r}`),
    `10. Próxima inspección: ${record.nextInspectionDate}`,
    '',
    '---',
    'Este informe es orientativo. La inspección oficial debe ser realizada',
    'por persona competente según UNE 58014 y UNE 58018.',
  ]
  return lines.join('\n')
}

export { LIFECYCLE_STATE_LABELS }
