export type CatalogValidationStatus = 'inferred' | 'extracted' | 'verified'

export type SectionProperties = {
  areaCm2?: number
  iyCm4?: number
  izCm4?: number
  wyCm3?: number
  wzCm3?: number
  torsionConstantCm4?: number
  warpingConstantCm6?: number
}

export type ManufacturerComponent = {
  id: string
  manufacturer: string
  family: string
  partCode: string
  description: string
  profileType: 'open' | 'closed' | 'builtUp' | 'plate' | 'anchor' | 'accessory' | 'unknown'
  dimensionsMm: {
    width?: number
    depth?: number
    height?: number
    thickness?: number
    length?: number
  }
  massKgPerM?: number
  sectionProperties: SectionProperties
  /** Original spreadsheet cells, retained without unit or engineering interpretation. */
  sourceValues?: Record<string, string | number | boolean | null>
  sourceDocument: string
  sourceRevision: string
  sourcePage: string
  validationStatus: CatalogValidationStatus
  validatedBy?: string
  validationDate?: string
  notes: string
}

export type ManufacturerCatalog = {
  schemaVersion: 1
  components: ManufacturerComponent[]
}

const positiveOptional = (value: unknown) => value === undefined || (typeof value === 'number' && Number.isFinite(value) && value > 0)

export function validateManufacturerComponent(value: unknown): value is ManufacturerComponent {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<ManufacturerComponent>
  if (typeof item.id !== 'string' || !item.id.trim()) return false
  if (typeof item.manufacturer !== 'string' || !item.manufacturer.trim()) return false
  if (typeof item.family !== 'string' || typeof item.partCode !== 'string') return false
  if (!['open', 'closed', 'builtUp', 'plate', 'anchor', 'accessory', 'unknown'].includes(item.profileType ?? '')) return false
  if (!item.dimensionsMm || typeof item.dimensionsMm !== 'object') return false
  if (!Object.values(item.dimensionsMm).every(positiveOptional) || !positiveOptional(item.massKgPerM)) return false
  if (!item.sectionProperties || typeof item.sectionProperties !== 'object' || !Object.values(item.sectionProperties).every(positiveOptional)) return false
  if (item.sourceValues !== undefined && (!item.sourceValues || typeof item.sourceValues !== 'object' || !Object.values(item.sourceValues).every(value => value === null || ['string', 'number', 'boolean'].includes(typeof value)))) return false
  if (!['inferred', 'extracted', 'verified'].includes(item.validationStatus ?? '')) return false
  if (typeof item.sourceDocument !== 'string' || typeof item.sourceRevision !== 'string' || typeof item.sourcePage !== 'string') return false
  if (typeof item.notes !== 'string') return false
  if (item.validationStatus === 'verified' && (!item.sourceDocument.trim() || !item.sourcePage.trim() || !item.sourceRevision.trim() || !item.validatedBy?.trim() || !item.validationDate?.trim())) return false
  return true
}

export function createEmptyManufacturerCatalog(): ManufacturerCatalog {
  return { schemaVersion: 1, components: [] }
}
