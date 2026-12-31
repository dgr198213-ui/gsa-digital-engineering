import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { importRackLookupWorkbook } from './excelLookupImport'

describe('importRackLookupWorkbook', () => {
  it('imports supported lookup sheets and preserves raw values without validating capacities', () => {
    const workbook = XLSX.utils.book_new()
    const rows = [
      ['Título'], ['Subtítulo'], [],
      ['Denominacion_Lookup', 'Fabricante', 'Canto_H_mm', 'Carga_Max_Par_kg'],
      ['Viga prueba', 'Fabricante X', 100, 2500],
    ]
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Lookup_Largueros_Vigas')
    const data = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const result = importRackLookupWorkbook(data, 'catalogo.xlsx')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].designation).toBe('Viga prueba')
    expect(result.rows[0].values.Carga_Max_Par_kg).toBe(2500)
    expect(result.rows[0].dataStatus).toBe('extracted-unverified')
    expect(result.sheets.Lookup_Largueros_Vigas).toBe(1)
    expect(result.warnings).toHaveLength(2)
  })
})
