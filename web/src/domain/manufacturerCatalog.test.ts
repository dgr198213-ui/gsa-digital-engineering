import { describe, expect, it } from 'vitest'
import { createEmptyManufacturerCatalog, validateManufacturerComponent, type ManufacturerComponent } from './manufacturerCatalog'

const base: ManufacturerComponent = {
  id: 'mfr-001', manufacturer: 'Fabricante', family: 'Bastidor', partCode: 'REF-001',
  description: 'Perfil de montante', profileType: 'open',
  dimensionsMm: { width: 90, depth: 70, thickness: 2 },
  massKgPerM: 3.2, sectionProperties: { areaCm2: 4.1 },
  sourceDocument: 'catalogo.pdf', sourceRevision: 'Rev. 2', sourcePage: '12',
  validationStatus: 'extracted', notes: ''
}

describe('manufacturer component catalog', () => {
  it('starts empty and versioned', () => {
    expect(createEmptyManufacturerCatalog()).toEqual({ schemaVersion: 1, components: [] })
  })
  it('accepts extracted data with traceable source', () => {
    expect(validateManufacturerComponent(base)).toBe(true)
  })
  it('requires source and reviewer metadata for verified data', () => {
    expect(validateManufacturerComponent({ ...base, validationStatus: 'verified' })).toBe(false)
    expect(validateManufacturerComponent({ ...base, validationStatus: 'verified', validatedBy: 'Inspector', validationDate: '2026-12-29' })).toBe(true)
  })
  it('rejects non-positive dimensions', () => {
    expect(validateManufacturerComponent({ ...base, dimensionsMm: { width: 0 } })).toBe(false)
  })
})
