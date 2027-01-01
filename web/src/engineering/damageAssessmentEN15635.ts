import type { RackSystem, RackPart } from '../domain/model'

export type DamageLevel = 'verde' | 'ambar' | 'rojo'

export type DamageCode =
  | 'DB' // Doblado
  | 'DF' // Deformación
  | 'FV' // Fuera de Verticalidad
  | 'DC' // Descolocación
  | 'DR' // Deformación Residual
  | 'DS' // Defecto de Soldadura
  | 'DU' // Deformación de Uñas
  | 'DP' // Defecto de Pintura
  | 'FH' // Fuera de Horizontalidad

export type DamageAssessment = {
  partId: string
  partKind: RackPart['kind']
  damageCode: DamageCode
  measurementMm: number
  beamLengthMm?: number
  level: DamageLevel
  requiresAction: 'vigilancia' | 'actuacion-pronta' | 'descarga-inmediata'
  description: string
  actionDeadline?: string
}

export type RatingPlate = {
  systemId: string
  systemName: string
  maxLoadPerPalletKg: number
  maxLoadPerLevelKg: number
  maxLoadPerBayKg: number
  numberOfLevels: number
  bayWidthMm: number
  heightMm: number
  depthMm: number
  clearanceDmm: number // Distance between beam levels
  clearanceEmm: number // Height to first beam level
  manufacturer?: string
  standardReference: string
  issueDate: string
  safetyWarnings: string[]
}

/**
 * Damage codes per EN 15635 and compendium
 */
export const DAMAGE_CODES: Record<DamageCode, string> = {
  DB: 'Doblado (deformación plástica severa)',
  DF: 'Deformación (deformación lineal generalizada)',
  FV: 'Fuera de Verticalidad (desplome del bastidor)',
  DC: 'Descolocación (anclajes, pernos, placas)',
  DR: 'Deformación Residual (flecha remanente)',
  DS: 'Defecto de Soldadura (grietas, fisuras)',
  DU: 'Deformación de Uñas (lengüetas de enganche)',
  DP: 'Defecto de Pintura (oxidación)',
  FH: 'Fuera de Horizontalidad (desnivel entre largueros)',
}

/**
 * Beam residual deformation limits per compendium (EN 15635 / FNMT)
 * Vertical: ≤ 0.20 × (L/200)
 * Lateral: ≤ 0.50 × (L/200)
 */
export function getBeamResidualLimits(beamLengthMm: number): { verticalMaxMm: number; lateralMaxMm: number; nominalDeflectionMm: number } {
  const nominalDeflection = beamLengthMm / 200
  return {
    nominalDeflectionMm: nominalDeflection,
    verticalMaxMm: 0.20 * nominalDeflection,
    lateralMaxMm: 0.50 * nominalDeflection,
  }
}

/**
 * Upright damage limits per EN 15635
 */
export const UPRIGHT_LIMITS = {
  greenMaxMm: 3,
  amberMaxMm: 10,
} as const

/**
 * Assesses damage per EN 15635 with compendium limits.
 */
export function assessDamageEN15635(
  part: RackPart,
  measurementMm: number,
  damageCode: DamageCode,
  beamLengthMm?: number,
): DamageAssessment {
  const isBeam = part.kind === 'beam' || part.kind === 'cantileverArm'
  
  let level: DamageLevel
  let requiresAction: DamageAssessment['requiresAction']
  let description: string
  let actionDeadline: string | undefined
  
  if (isBeam && beamLengthMm) {
    // Beam residual deformation check
    const limits = getBeamResidualLimits(beamLengthMm)
    if (measurementMm <= limits.verticalMaxMm) {
      level = 'verde'
      requiresAction = 'vigilancia'
      description = 'Deformación residual dentro de límites. Reevaluar en próxima inspección anual.'
    } else if (measurementMm <= limits.lateralMaxMm) {
      level = 'ambar'
      requiresAction = 'actuacion-pronta'
      description = 'Deformación residual supera límite vertical. Etiquetar y prohibir nuevas cargas. Plazo: 1 mes.'
      actionDeadline = '1 mes'
    } else {
      level = 'rojo'
      requiresAction = 'descarga-inmediata'
      description = 'Deformación residual crítica. Descarga inmediata, aislamiento y sustitución por componente nuevo idéntico.'
    }
  } else {
    // Upright/other damage check
    if (measurementMm <= UPRIGHT_LIMITS.greenMaxMm) {
      level = 'verde'
      requiresAction = 'vigilancia'
      description = 'Daño leve dentro de tolerancias. Registrar en informe ITE.'
    } else if (measurementMm <= UPRIGHT_LIMITS.amberMaxMm) {
      level = 'ambar'
      requiresAction = 'actuacion-pronta'
      description = 'Daño peligroso que supera límites. Etiquetar, prohibir nuevas cargas. Plazo: 1 mes.'
      actionDeadline = '1 mes'
    } else {
      level = 'rojo'
      requiresAction = 'descarga-inmediata'
      description = 'Daño crítico. Descarga inmediata, aislamiento perimetral, sustitución por repuesto idéntico. PROHIBIDA reparación por enderezado.'
    }
  }
  
  return {
    partId: part.id,
    partKind: part.kind,
    damageCode,
    measurementMm,
    ...(beamLengthMm ? { beamLengthMm } : {}),
    level,
    requiresAction,
    description: `${DAMAGE_CODES[damageCode]}: ${description}`,
    ...(actionDeadline ? { actionDeadline } : {}),
  }
}

/**
 * Generates rating plate per EN 15635 Annex B with NTP 852 warnings.
 */
export type RatingPlateInput = {
  /** Carga máxima admisible verificada por palet (kg), aportada por el fabricante/proyecto. */
  maxLoadPerPalletKg: number
}

/**
 * Genera la placa de características. Las cargas admisibles DEBEN aportarse
 * como dato verificado: nunca se inventan a partir de un peso típico
 * (auditoría 2027-01-01: antes se fijaba 750 kg por palet y se presentaba
 * como carga máxima admisible sin cálculo ni capacidad real).
 */
export function generateRatingPlateEN15635(system: RackSystem, input: RatingPlateInput): RatingPlate {
  const palletWeightKg = input.maxLoadPerPalletKg
  if (!Number.isFinite(palletWeightKg) || palletWeightKg <= 0) {
    throw new Error('La placa de características requiere una carga máxima admisible por palet verificada (> 0 kg).')
  }
  const maxLoadPerLevelKg = system.palletsPerLevel * palletWeightKg
  const maxLoadPerBayKg = maxLoadPerLevelKg * system.levels
  const levelsHeight = system.heightMm / (system.levels + 1)
  
  return {
    systemId: system.id,
    systemName: system.name,
    maxLoadPerPalletKg: palletWeightKg,
    maxLoadPerLevelKg,
    maxLoadPerBayKg,
    numberOfLevels: system.levels,
    bayWidthMm: system.bayWidthMm,
    heightMm: system.heightMm,
    depthMm: system.depthMm,
    clearanceDmm: Math.round(levelsHeight),
    clearanceEmm: Math.round(levelsHeight),
    standardReference: 'UNE-EN 15635:2010 / NTP 852',
    issueDate: new Date().toISOString().split('T')[0],
    safetyWarnings: [
      'Cargas máximas admisibles según datos verificados del fabricante/proyecto',
      'No modificar la estructura sin aprobación del proveedor',
      'PROHIBIDO trepar por la estructura',
      'Informar de cualquier daño al PRSES',
      'Cargas uniformemente distribuidas',
      'Consultar siempre la norma EN 15635',
    ],
  }
}

/**
 * Generates rating plate content with safety warnings.
 */
export function generateRatingPlateContentEN15635(plate: RatingPlate): string {
  return [
    'PLACA DE CARACTERISTICAS',
    '=========================',
    'UNE-EN 15635:2010 / NTP 852',
    '',
    `SISTEMA: ${plate.systemName}`,
    `ID: ${plate.systemId}`,
    '',
    'CARGAS MAXIMAS ADMISIBLES:',
    `  Por palet: ${plate.maxLoadPerPalletKg} kg`,
    `  Por nivel: ${plate.maxLoadPerLevelKg} kg`,
    `  Por modulo: ${plate.maxLoadPerBayKg} kg`,
    '',
    'DIMENSIONES:',
    `  Niveles: ${plate.numberOfLevels}`,
    `  Ancho vano: ${plate.bayWidthMm} mm`,
    `  Altura: ${plate.heightMm} mm`,
    `  Profundidad: ${plate.depthMm} mm`,
    `  Cota d (entre niveles): ${plate.clearanceDmm} mm`,
    `  Cota e (primer nivel): ${plate.clearanceEmm} mm`,
    '',
    'AVISOS DE SEGURIDAD:',
    ...plate.safetyWarnings.map((w, i) => `  ${i + 1}. ${w}`),
    '',
    `Fecha: ${plate.issueDate}`,
    '',
    '---',
    'COLOCAR EN CABECERAS DE ALINEACION, VISIBLE Y PERMANENTE.',
  ].join('\n')
}

/**
 * Biomechanical limits per ISO/TR 12295 and Directive 90/269/CEE
 */
export const BIOMECHANICAL_LIMITS = {
  mujeres: { fuerzaInicialN: 240, fuerzaMantenidaN: 150 },
  hombres: { fuerzaInicialN: 360, fuerzaMantenidaN: 250 },
 _conditions: [
    'Involucración corporal completa',
    'Ejecución unipersonal erguida',
    'Aplicación bimanual simétrica',
    'Cinemática suave y controlada',
    'Posicionamiento frontal directo',
    'Ausencia de asistencias externas',
  ],
} as const

/**
 * Default yield strengths per EN 15512 when material not specified
 */
export const DEFAULT_YIELD_STRENGTHS = {
  laminadoCalienteMPa: 200, // Hot-rolled steel
  conformadoFrioMPa: 140,   // Cold-formed steel
} as const

/**
 * NTP 852 safety requirements (updated from compendium)
 */
export const NTP852_REQUIREMENTS = {
  uprightProtector: {
    minHeightMm: 400,
    minEnergyAbsorptionNm: 400,
    measurementHeightRangeMm: { min: 100, max: 400 },
  },
  frameExtension: {
    exteriorMm: 500,
    interiorMm: 100,
  },
  pedestrianPassage: {
    minWidthMm: 1000,
  },
  safetyPinResistanceN: 5000, // 5 kN per POLYPAL/NTP 852
  basePlateContact: {
    minContactPercent: 100,
    groutRequired: true,
  },
  concreteBearingCapacity: {
    formula: 'fj = 2.5 * fck / 1.5',
    gammaM: 1.5,
  },
} as const

/**
 * Manufacturer specifications from compendium
 */
export const MANUFACTURER_SPECS = {
  POLYPAL: {
    uprights: ['MX 83', 'MX 89', 'MX 110'],
    beams: ['M320', 'M520', 'M525', 'M52R', 'M53R'],
    steelThicknessMm: [2, 2.5, 3],
    connectionType: 'bulon-cilindrico-remachado',
    safetyPinResistanceN: 5000,
    beamType: 'tubo-continuo-fleje-unico',
  },
  RECORD: {
    process: 'perfilado-en-frio-continuo',
    surfaceTreatment: 'fosfatado-pintura-polvo-horno',
    warrantyVoidConditions: [
      'Modificar numero de largueros o niveles',
      'Alterar perfiles o espesores',
      'Modificar cotas de elevacion',
      'Suprimir o adicionar niveles',
      'Manipular o cortar componentes',
    ],
  },
  MECALUX: {
    qualityCertification: 'ISO 9001',
    systems: ['APR', 'Drive-in', 'Movirack', 'Pallet Shuttle', 'Push-back', 'Autoportante'],
  },
} as const
