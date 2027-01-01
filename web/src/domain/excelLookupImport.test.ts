// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import writeXlsxFile from 'write-excel-file'
import { importRackLookupWorkbook } from './excelLookupImport'

const cell = (value: string | number) => ({ value, type: typeof value === 'number' ? Number : String })

describe('importRackLookupWorkbook', () => {
  it('imports supported lookup sheets and preserves raw values without validating capacities', async () => {
    const dataArray = [
      [cell('Título')], [cell('Subtítulo')], [],
      [cell('Denominacion_Lookup'), cell('Fabricante'), cell('Canto_H_mm'), cell('Carga_Max_Par_kg')],
      [cell('Viga prueba'), cell('Fabricante X'), cell(100), cell(2500)],
    ]
    const blob = await writeXlsxFile(dataArray, { sheet: 'Lookup_Largueros_Vigas' }) as unknown as Blob
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(blob)
    })
    const result = await importRackLookupWorkbook(buffer, 'catalogo.xlsx')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].designation).toBe('Viga prueba')
    expect(result.rows[0].values.Carga_Max_Par_kg).toBe(2500)
    expect(result.rows[0].dataStatus).toBe('extracted-unverified')
    expect(result.sheets.Lookup_Largueros_Vigas).toBe(1)
    expect(result.warnings).toHaveLength(2)
  })

  it('rejects oversized workbooks before parsing', async () => {
    await expect(importRackLookupWorkbook(new ArrayBuffer(11 * 1024 * 1024), 'grande.xlsx'))
      .rejects.toThrow(/tamaño máximo/)
  })
})
