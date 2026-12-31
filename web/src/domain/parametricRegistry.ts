export type ParametricIssue = {
  code: string
  field: string
  message: string
}

export type ParameterUnit = 'mm' | 'count' | 'boolean' | 'text'

export type ParameterDefinition = {
  key: string
  label: string
  unit: ParameterUnit
  required: boolean
  min?: number
  max?: number
  defaultValue?: number | boolean | string
  description?: string
}

export type TypologyId = 'conventional' | 'cantilever' | 'drive-in' | 'push-back' | 'pallet-live' | 'mezzanine'

export type TypologyDefinition = {
  id: TypologyId
  name: string
  description: string
  parameters: readonly ParameterDefinition[]
  validate: (values: Record<string, number | boolean | string>) => ParametricIssue[]
}

const conventionalParameters: readonly ParameterDefinition[] = [
  { key: 'bayCount', label: 'Número de vanos', unit: 'count', required: true, min: 1, max: 100, defaultValue: 3 },
  { key: 'bayWidthMm', label: 'Ancho de vano', unit: 'mm', required: true, min: 500, max: 6000, defaultValue: 2700 },
  { key: 'depthMm', label: 'Profundidad', unit: 'mm', required: true, min: 300, max: 3000, defaultValue: 1100 },
  { key: 'heightMm', label: 'Altura', unit: 'mm', required: true, min: 500, max: 30000, defaultValue: 6000 },
  { key: 'levels', label: 'Número de niveles', unit: 'count', required: true, min: 1, max: 30, defaultValue: 4 },
  { key: 'palletsPerLevel', label: 'Palets por nivel', unit: 'count', required: true, min: 1, max: 4, defaultValue: 2 },
  { key: 'palletWidthMm', label: 'Ancho de palet', unit: 'mm', required: true, min: 100, max: 3000, defaultValue: 1200 },
  { key: 'palletDepthMm', label: 'Fondo de palet', unit: 'mm', required: true, min: 100, max: 3000, defaultValue: 1000 },
  { key: 'uprightWidthMm', label: 'Ancho gráfico de montante', unit: 'mm', required: true, min: 40, max: 300, defaultValue: 90 },
  { key: 'bracePanels', label: 'Diagonales por bastidor', unit: 'count', required: true, min: 1, max: 50, defaultValue: 10 },
  { key: 'includeAnchors', label: 'Mostrar símbolos de anclaje', unit: 'boolean', required: true, defaultValue: true },
  { key: 'includeProtectors', label: 'Mostrar protectores', unit: 'boolean', required: true, defaultValue: true },
] as const

function validateConventionalValues(values: Record<string, number | boolean | string>): ParametricIssue[] {
  const issues: ParametricIssue[] = []
  for (const param of conventionalParameters) {
    const value = values[param.key]
    if (param.required && (value === undefined || value === null)) {
      issues.push({ code: 'PARAM_REQUIRED', field: param.key, message: `${param.label} es obligatorio.` })
      continue
    }
    if (param.unit === 'boolean') {
      if (typeof value !== 'boolean') issues.push({ code: 'PARAM_INVALID_BOOLEAN', field: param.key, message: `${param.label} debe ser booleano.` })
      continue
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ code: 'PARAM_NOT_FINITE', field: param.key, message: `${param.label}: debe ser un número finito.` })
      continue
    }
    if (param.min !== undefined && value < param.min) issues.push({ code: 'PARAM_BELOW_MIN', field: param.key, message: `${param.label}: mínimo ${param.min}.` })
    if (param.max !== undefined && value > param.max) issues.push({ code: 'PARAM_ABOVE_MAX', field: param.key, message: `${param.label}: máximo ${param.max}.` })
    if (param.unit === 'count' && !Number.isInteger(value)) issues.push({ code: 'PARAM_NOT_INTEGER', field: param.key, message: `${param.label}: debe ser entero.` })
  }
  if (issues.length) return issues
  const bayWidth = values.bayWidthMm as number
  const uprightWidth = values.uprightWidthMm as number
  const palletsPerLevel = values.palletsPerLevel as number
  const palletWidth = values.palletWidthMm as number
  const palletDepth = values.palletDepthMm as number
  const depth = values.depthMm as number
  const height = values.heightMm as number
  const levels = values.levels as number
  const clearBayWidth = bayWidth - uprightWidth
  const palletSlotWidth = clearBayWidth / palletsPerLevel
  if (palletSlotWidth <= 0 || palletWidth > palletSlotWidth) {
    issues.push({ code: 'PALLET_WIDTH_EXCEEDS_SLOT', field: 'palletWidthMm', message: 'El ancho del palet supera el espacio disponible por posición.' })
  }
  if (palletDepth > depth) {
    issues.push({ code: 'PALLET_DEPTH_EXCEEDS_RACK', field: 'palletDepthMm', message: 'El fondo del palet supera la profundidad del sistema.' })
  }
  if (height / (levels + 1) < 150) {
    issues.push({ code: 'LEVEL_PITCH_TOO_SMALL', field: 'levels', message: 'La separación vertical es inferior a 150 mm.' })
  }
  return issues
}

const mezzanineParameters: readonly ParameterDefinition[] = [
  { key: 'bayCount', label: 'Número de vanos', unit: 'count', required: true, min: 1, max: 30, defaultValue: 3 },
  { key: 'bayWidthMm', label: 'Luz longitudinal por vano', unit: 'mm', required: true, min: 1000, max: 8000, defaultValue: 4000 },
  { key: 'depthMm', label: 'Profundidad de plataforma', unit: 'mm', required: true, min: 1000, max: 12000, defaultValue: 6000 },
  { key: 'heightMm', label: 'Altura de plataforma', unit: 'mm', required: true, min: 1800, max: 10000, defaultValue: 3000 },
  { key: 'uprightWidthMm', label: 'Dimensión gráfica de pilares', unit: 'mm', required: true, min: 80, max: 400, defaultValue: 160 },
  { key: 'mainBeamWidthMm', label: 'Ancho gráfico de viga principal', unit: 'mm', required: true, min: 80, max: 400, defaultValue: 160 },
  { key: 'mainBeamDepthMm', label: 'Canto gráfico de viga principal', unit: 'mm', required: true, min: 100, max: 800, defaultValue: 300 },
  { key: 'joistWidthMm', label: 'Ancho gráfico de vigueta', unit: 'mm', required: true, min: 40, max: 200, defaultValue: 80 },
  { key: 'joistDepthMm', label: 'Canto gráfico de vigueta', unit: 'mm', required: true, min: 80, max: 500, defaultValue: 200 },
  { key: 'joistSpacingMm', label: 'Separación gráfica de viguetas', unit: 'mm', required: true, min: 300, max: 2000, defaultValue: 1000 },
  { key: 'deckThicknessMm', label: 'Espesor gráfico de pavimento', unit: 'mm', required: true, min: 20, max: 150, defaultValue: 50 },
  { key: 'railingHeightMm', label: 'Altura de barandilla', unit: 'mm', required: true, min: 900, max: 1500, defaultValue: 1100 },
  { key: 'includeAnchors', label: 'Mostrar anclajes esquemáticos', unit: 'boolean', required: true, defaultValue: true },
  { key: 'includeStair', label: 'Incluir escalera esquemática', unit: 'boolean', required: true, defaultValue: true },
  { key: 'stairWidthMm', label: 'Ancho gráfico de escalera', unit: 'mm', required: true, min: 700, max: 1600, defaultValue: 1000 },
  { key: 'stairRunMm', label: 'Desarrollo gráfico de escalera', unit: 'mm', required: true, min: 1500, max: 6000, defaultValue: 3000 },
] as const

function validateMezzanineValues(values: Record<string, number | boolean | string>): ParametricIssue[] {
  const issues: ParametricIssue[] = []
  for (const param of mezzanineParameters) {
    const value = values[param.key]
    if (param.required && (value === undefined || value === null)) {
      issues.push({ code: 'PARAM_REQUIRED', field: param.key, message: `${param.label} es obligatorio.` })
      continue
    }
    if (param.unit === 'boolean') {
      if (typeof value !== 'boolean') issues.push({ code: 'PARAM_INVALID_BOOLEAN', field: param.key, message: `${param.label} debe ser booleano.` })
      continue
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ code: 'PARAM_NOT_FINITE', field: param.key, message: `${param.label}: debe ser un número finito.` })
      continue
    }
    if (param.min !== undefined && value < param.min) issues.push({ code: 'PARAM_BELOW_MIN', field: param.key, message: `${param.label}: mínimo ${param.min}.` })
    if (param.max !== undefined && value > param.max) issues.push({ code: 'PARAM_ABOVE_MAX', field: param.key, message: `${param.label}: máximo ${param.max}.` })
    if (param.unit === 'count' && !Number.isInteger(value)) issues.push({ code: 'PARAM_NOT_INTEGER', field: param.key, message: `${param.label}: debe ser entero.` })
  }
  if (issues.length) return issues
  const bayWidth = values.bayWidthMm as number
  const width = (values.bayCount as number) * bayWidth
  const depth = values.depthMm as number
  const beamWidth = values.mainBeamWidthMm as number
  const joistSpacing = values.joistSpacingMm as number
  const stairWidth = values.stairWidthMm as number
  const platformHeight = values.heightMm as number
  const joistDepth = values.joistDepthMm as number
  const deckThickness = values.deckThicknessMm as number
  const joistWidth = values.joistWidthMm as number
  if (joistDepth >= platformHeight - deckThickness) issues.push({ code: 'MEZZANINE_JOIST_TOO_DEEP', field: 'joistDepthMm', message: 'El canto de vigueta supera la altura disponible bajo el pavimento.' })
  if (joistWidth >= bayWidth) issues.push({ code: 'MEZZANINE_JOIST_TOO_WIDE', field: 'joistWidthMm', message: 'El ancho gráfico de vigueta debe ser menor que la luz del vano.' })
  if (beamWidth * 2 >= depth) issues.push({ code: 'MEZZANINE_BEAM_DEPTH_EXCEEDS_PLATFORM', field: 'mainBeamWidthMm', message: 'El ancho gráfico de las vigas principales no cabe en la profundidad de plataforma.' })
  if (joistSpacing > width) issues.push({ code: 'MEZZANINE_JOIST_SPACING_EXCEEDS_LENGTH', field: 'joistSpacingMm', message: 'La separación de viguetas supera la longitud de la plataforma.' })
  if (values.includeStair === true && stairWidth >= width) issues.push({ code: 'MEZZANINE_STAIR_TOO_WIDE', field: 'stairWidthMm', message: 'La escalera debe dejar espacio para el hueco de acceso.' })
  return issues
}

const cantileverParameters: readonly ParameterDefinition[] = [
  { key: 'armCount', label: 'Número de brazos por nivel', unit: 'count', required: true, min: 1, max: 20, defaultValue: 2 },
  { key: 'armLengthMm', label: 'Longitud de brazo', unit: 'mm', required: true, min: 300, max: 3000, defaultValue: 1200 },
  { key: 'columnCount', label: 'Número de columnas', unit: 'count', required: true, min: 2, max: 20, defaultValue: 3 },
  { key: 'columnSpacingMm', label: 'Separación entre columnas', unit: 'mm', required: true, min: 500, max: 6000, defaultValue: 2000 },
  { key: 'depthMm', label: 'Profundidad', unit: 'mm', required: true, min: 300, max: 3000, defaultValue: 900 },
  { key: 'heightMm', label: 'Altura', unit: 'mm', required: true, min: 500, max: 30000, defaultValue: 6000 },
  { key: 'levels', label: 'Número de niveles', unit: 'count', required: true, min: 1, max: 30, defaultValue: 4 },
  { key: 'uprightWidthMm', label: 'Ancho de columna', unit: 'mm', required: true, min: 40, max: 300, defaultValue: 120 },
] as const

function validateCantileverValues(values: Record<string, number | boolean | string>): ParametricIssue[] {
  const issues: ParametricIssue[] = []
  for (const param of cantileverParameters) {
    const value = values[param.key]
    if (param.required && (value === undefined || value === null)) {
      issues.push({ code: 'PARAM_REQUIRED', field: param.key, message: `${param.label} es obligatorio.` })
      continue
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ code: 'PARAM_NOT_FINITE', field: param.key, message: `${param.label}: debe ser un número finito.` })
      continue
    }
    if (param.min !== undefined && value < param.min) issues.push({ code: 'PARAM_BELOW_MIN', field: param.key, message: `${param.label}: mínimo ${param.min}.` })
    if (param.max !== undefined && value > param.max) issues.push({ code: 'PARAM_ABOVE_MAX', field: param.key, message: `${param.label}: máximo ${param.max}.` })
    if (param.unit === 'count' && !Number.isInteger(value)) issues.push({ code: 'PARAM_NOT_INTEGER', field: param.key, message: `${param.label}: debe ser entero.` })
  }
  if (issues.length) return issues
  const armLength = values.armLengthMm as number
  const depth = values.depthMm as number
  if (armLength > depth * 2) {
    issues.push({ code: 'ARM_LENGTH_EXCEEDS_DEPTH', field: 'armLengthMm', message: 'La longitud del brazo es excesiva respecto a la profundidad.' })
  }
  return issues
}

export const TYPOLOGY_REGISTRY: Readonly<Record<TypologyId, TypologyDefinition>> = {
  conventional: {
    id: 'conventional',
    name: 'Convencional',
    description: 'Estantería convencional con largueros y montantes. Palets almacenados por nivel.',
    parameters: conventionalParameters,
    validate: validateConventionalValues,
  },
  cantilever: {
    id: 'cantilever',
    name: 'Cantiléver',
    description: 'Estantería de cantiléver para materiales largos (tuberías, perfiles, madera). Brazos sin montante frontal.',
    parameters: cantileverParameters,
    validate: validateCantileverValues,
  },
  'drive-in': {
    id: 'drive-in',
    name: 'Drive-in',
    description: 'Estantería drive-in de compactación. Carretillas entran dentro de la estructura.',
    parameters: conventionalParameters,
    validate: validateConventionalValues,
  },
  'push-back': {
    id: 'push-back',
    name: 'Push-back',
    description: 'Estantería push-back con carriles inclinados y carros deslizantes.',
    parameters: conventionalParameters,
    validate: validateConventionalValues,
  },
  'pallet-live': {
    id: 'pallet-live',
    name: 'Pallet live',
    description: 'Estantería de flujo dinámico con rodillos o carriles.',
    parameters: conventionalParameters,
    validate: validateConventionalValues,
  },
  mezzanine: {
    id: 'mezzanine',
    name: 'Entreplanta',
    description: 'Entreplanta autoportante con pilares, vigas principales, viguetas, pavimento, protección perimetral y escalera esquemática.',
    parameters: mezzanineParameters,
    validate: validateMezzanineValues,
  },
}

export function listTypologies(): readonly TypologyDefinition[] {
  return Object.values(TYPOLOGY_REGISTRY)
}

export function getTypology(id: TypologyId): TypologyDefinition {
  return TYPOLOGY_REGISTRY[id]
}

export function validateTypologyValues(id: TypologyId, values: Record<string, number | boolean | string>): ParametricIssue[] {
  return TYPOLOGY_REGISTRY[id].validate(values)
}

export function getDefaultValues(id: TypologyId): Record<string, number | boolean | string> {
  const definition = TYPOLOGY_REGISTRY[id]
  const defaults: Record<string, number | boolean | string> = {}
  for (const param of definition.parameters) {
    if (param.defaultValue !== undefined) defaults[param.key] = param.defaultValue
  }
  return defaults
}
