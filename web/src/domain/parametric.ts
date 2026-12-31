import type { RackInput } from './rackSystem'
import type { RackSystem } from './model'

export type ParametricIssue = {
  code: string
  field: keyof RackInput
  message: string
}

export type RackParameterDefinition = {
  key: keyof Omit<RackInput, 'x' | 'y'>
  label: string
  unit: 'mm' | 'count' | 'boolean'
  required: true
  min?: number
  max?: number
}

export const CONVENTIONAL_RACK_PARAMETERS: readonly RackParameterDefinition[] = [
  { key: 'bayCount', label: 'Número de vanos', unit: 'count', required: true, min: 1, max: 100 },
  { key: 'bayWidthMm', label: 'Ancho de vano', unit: 'mm', required: true, min: 500, max: 6000 },
  { key: 'depthMm', label: 'Profundidad', unit: 'mm', required: true, min: 300, max: 3000 },
  { key: 'heightMm', label: 'Altura', unit: 'mm', required: true, min: 500, max: 30000 },
  { key: 'levels', label: 'Número de niveles', unit: 'count', required: true, min: 1, max: 30 },
  { key: 'palletsPerLevel', label: 'Palets por nivel', unit: 'count', required: true, min: 1, max: 4 },
  { key: 'palletWidthMm', label: 'Ancho de palet', unit: 'mm', required: true, min: 100, max: 3000 },
  { key: 'palletDepthMm', label: 'Fondo de palet', unit: 'mm', required: true, min: 100, max: 3000 },
  { key: 'uprightWidthMm', label: 'Ancho gráfico de montante', unit: 'mm', required: true, min: 40, max: 300 },
  { key: 'bracePanels', label: 'Diagonales por bastidor', unit: 'count', required: true, min: 1, max: 50 },
  { key: 'includeAnchors', label: 'Mostrar símbolos de anclaje', unit: 'boolean', required: true },
  { key: 'includeProtectors', label: 'Mostrar protectores', unit: 'boolean', required: true },
] as const

/**
 * Validación geométrica/de entrada del generador. No constituye una comprobación
 * de resistencia, estabilidad, capacidad ni conformidad normativa.
 */
export function validateConventionalRack(input: RackInput): ParametricIssue[] {
  const issues: ParametricIssue[] = []
  const numericKeys = CONVENTIONAL_RACK_PARAMETERS.filter(parameter => parameter.unit !== 'boolean')
  for (const parameter of numericKeys) {
    const value = input[parameter.key]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ code: 'PARAM_NOT_FINITE', field: parameter.key, message: `${parameter.label}: debe ser un número finito.` })
      continue
    }
    if (parameter.min !== undefined && value < parameter.min) {
      issues.push({ code: 'PARAM_BELOW_MIN', field: parameter.key, message: `${parameter.label}: mínimo geométrico admitido ${parameter.min}.` })
    }
    if (parameter.max !== undefined && value > parameter.max) {
      issues.push({ code: 'PARAM_ABOVE_MAX', field: parameter.key, message: `${parameter.label}: máximo de generación ${parameter.max}.` })
    }
    if (parameter.unit === 'count' && !Number.isInteger(value)) {
      issues.push({ code: 'PARAM_NOT_INTEGER', field: parameter.key, message: `${parameter.label}: debe ser un número entero.` })
    }
  }
  if (typeof input.includeAnchors !== 'boolean') issues.push({ code: 'PARAM_INVALID_BOOLEAN', field: 'includeAnchors', message: 'La opción de anclajes debe ser booleana.' })
  if (typeof input.includeProtectors !== 'boolean') issues.push({ code: 'PARAM_INVALID_BOOLEAN', field: 'includeProtectors', message: 'La opción de protectores debe ser booleana.' })

  if (issues.length) return issues
  const clearBayWidth = input.bayWidthMm - input.uprightWidthMm
  const palletSlotWidth = clearBayWidth / input.palletsPerLevel
  if (palletSlotWidth <= 0 || input.palletWidthMm > palletSlotWidth) {
    issues.push({ code: 'PALLET_WIDTH_EXCEEDS_SLOT', field: 'palletWidthMm', message: 'El ancho del palet supera el espacio geométrico disponible por posición.' })
  }
  if (input.palletDepthMm > input.depthMm) {
    issues.push({ code: 'PALLET_DEPTH_EXCEEDS_RACK', field: 'palletDepthMm', message: 'El fondo del palet supera la profundidad del sistema.' })
  }
  if (input.heightMm / (input.levels + 1) < 150) {
    issues.push({ code: 'LEVEL_PITCH_TOO_SMALL', field: 'levels', message: 'La separación vertical resultante es inferior a 150 mm; revisa altura y número de niveles.' })
  }
  return issues
}

export function getRackSystemQuantities(system: Pick<RackSystem, 'parts'>) {
  const byKind = system.parts.reduce<Record<string, number>>((result, part) => {
    result[part.kind] = (result[part.kind] ?? 0) + 1
    return result
  }, {})
  return {
    total: system.parts.length,
    byKind,
  }
}
