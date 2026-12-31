import { describe, expect, it } from 'vitest'
import { lookupRowToManufacturerComponent } from './lookupComponentAdapter'
import type { LookupRow } from './excelLookupImport'
import { validateManufacturerComponent } from './manufacturerCatalog'

const row: LookupRow = {
  sheet: 'Lookup_Largueros_Vigas',
  designation: 'VIGA 100',
  manufacturer: 'Fabricante X',
  sourceFile: 'Tablas_Consulta_AutoCAD_Racks.xlsx',
  dataStatus: 'extracted-unverified',
  values: {
    Denominacion_Lookup: 'VIGA 100',
    Fabricante: 'Fabricante X',
    Ancho_mm: 100,
    Espesor_mm: 2.5,
    Area_cm2: 4.2,
    Carga_Max_Par_kg: 2500,
    Nota: 'dato de origen',
  },
}

describe('lookup component adapter', () => {
  it('normalizes only explicitly unit-labelled geometric and section fields', () => {
    const component = lookupRowToManufacturerComponent(row, 0)
    expect(component.dimensionsMm).toEqual({ width: 100, thickness: 2.5 })
    expect(component.sectionProperties.areaCm2).toBe(4.2)
    expect(component.massKgPerM).toBeUndefined()
    expect(component.profileType).toBe('unknown')
    expect(component.validationStatus).toBe('extracted')
    expect(component.sourceValues?.Carga_Max_Par_kg).toBe(2500)
    expect(component.sourceValues?.Nota).toBe('dato de origen')
    expect(validateManufacturerComponent(component)).toBe(true)
  })

  it('does not interpret capacity values as section properties or verified resistance', () => {
    const component = lookupRowToManufacturerComponent(row, 1)
    expect(component.sectionProperties).toEqual({ areaCm2: 4.2 })
    expect(component.validationStatus).not.toBe('verified')
    expect(component.sourceRevision).toBe('')
    expect(component.sourcePage).toBe('')
  })

  it('does not guess dimensions when headers omit explicit units', () => {
    const component = lookupRowToManufacturerComponent({
      ...row,
      values: { Denominacion_Lookup: 'VIGA 200', Ancho: 200, Espesor: 3 },
    }, 2)
    expect(component.dimensionsMm).toEqual({})
  })
})
