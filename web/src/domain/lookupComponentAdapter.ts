import type { LookupRow } from './excelLookupImport'
import type { ManufacturerComponent, SectionProperties } from './manufacturerCatalog'

type NumericField = { target: keyof ManufacturerComponent['dimensionsMm']; aliases: string[] }
const dimensionFields: NumericField[] = [
  { target: 'width', aliases: ['width', 'ancho'] },
  { target: 'depth', aliases: ['depth', 'fondo', 'profundidad'] },
  { target: 'height', aliases: ['height', 'alto', 'altura'] },
  { target: 'thickness', aliases: ['thickness', 'espesor'] },
  { target: 'length', aliases: ['length', 'largo', 'longitud'] },
]

const sectionFieldAliases: Record<string, keyof SectionProperties> = {
  area_cm2: 'areaCm2',
  iy_cm4: 'iyCm4',
  iz_cm4: 'izCm4',
  wy_cm3: 'wyCm3',
  wz_cm3: 'wzCm3',
  torsion_constant_cm4: 'torsionConstantCm4',
  warping_constant_cm6: 'warpingConstantCm6',
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) return undefined
  const parsed = Number(trimmed.replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

function familyFromSheet(sheet: LookupRow['sheet']): string {
  if (sheet === 'Lookup_Largueros_Vigas') return 'Largueros y vigas'
  if (sheet === 'Lookup_Montantes_Puntales') return 'Montantes y puntales'
  return 'Arriostramientos y diagonales'
}

/**
 * Converts a lookup row into a traceable catalog record.
 * Only explicit unit-bearing headers are normalized; all source cells remain intact.
 * No capacity field is interpreted as a verified resistance or calculation input.
 */
export function lookupRowToManufacturerComponent(row: LookupRow, index: number): ManufacturerComponent {
  const dimensionsMm: ManufacturerComponent['dimensionsMm'] = {}
  const sectionProperties: SectionProperties = {}
  let massKgPerM: number | undefined

  for (const [header, rawValue] of Object.entries(row.values)) {
    const key = normalizeHeader(header)
    for (const field of dimensionFields) {
      if (field.aliases.some(alias => key === `${alias}_mm`)) {
        const value = numericValue(rawValue)
        if (value !== undefined) dimensionsMm[field.target] = value
      }
    }
    const sectionTarget = sectionFieldAliases[key]
    if (sectionTarget) {
      const value = numericValue(rawValue)
      if (value !== undefined) sectionProperties[sectionTarget] = value
    }
    if (key === 'mass_kg_m' || key === 'peso_kg_m' || key === 'masa_kg_m') {
      massKgPerM = numericValue(rawValue)
    }
  }

  const safePart = row.designation.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'
  return {
    id: `lookup-${row.sheet}-${index + 1}-${safePart}`,
    manufacturer: row.manufacturer.trim() || 'Sin fabricante indicado',
    family: familyFromSheet(row.sheet),
    partCode: row.designation,
    description: row.designation,
    profileType: 'unknown',
    dimensionsMm,
    massKgPerM,
    sectionProperties,
    sourceDocument: row.sourceFile,
    sourceRevision: '',
    sourcePage: '',
    validationStatus: 'extracted',
    notes: 'Registro extraído de Lookup Excel. Geometría de sección y propiedades resistentes pendientes de revisión.',
    sourceValues: row.values,
  }
}
