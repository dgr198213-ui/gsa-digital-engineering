import * as XLSX from 'xlsx'

export type RackLookupSheet = 'Lookup_Largueros_Vigas' | 'Lookup_Montantes_Puntales' | 'Lookup_Arriostramientos_Diag'
export type LookupRow = { sheet: RackLookupSheet; designation: string; manufacturer: string; values: Record<string, string | number | boolean | null>; sourceFile: string; dataStatus: 'extracted-unverified' }
export type LookupImportResult = { rows: LookupRow[]; sheets: Record<RackLookupSheet, number>; warnings: string[] }

const supportedSheets: RackLookupSheet[] = ['Lookup_Largueros_Vigas', 'Lookup_Montantes_Puntales', 'Lookup_Arriostramientos_Diag']
const text = (value: unknown) => value == null ? '' : String(value).trim()
const cellValue = (value: unknown): string | number | boolean | null =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null

export function importRackLookupWorkbook(data: ArrayBuffer, sourceFile: string): LookupImportResult {
  const workbook = XLSX.read(data, { type: 'array', cellDates: false })
  const rows: LookupRow[] = []
  const sheets = Object.fromEntries(supportedSheets.map(name => [name, 0])) as Record<RackLookupSheet, number>
  const warnings: string[] = []
  for (const sheetName of supportedSheets) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) { warnings.push(`No se encontró la hoja ${sheetName}.`); continue }
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true })
    const headerIndex = matrix.findIndex(row => row.some(cell => text(cell) === 'Denominacion_Lookup'))
    if (headerIndex < 0) { warnings.push(`La hoja ${sheetName} no contiene la cabecera Denominacion_Lookup.`); continue }
    const headers = matrix[headerIndex].map(text)
    for (const raw of matrix.slice(headerIndex + 1)) {
      if (!raw.some(value => value != null && text(value) !== '')) continue
      const values: Record<string, string | number | boolean | null> = {}
      headers.forEach((header, index) => { if (header) values[header] = cellValue(raw[index]) })
      const designation = text(values.Denominacion_Lookup)
      if (!designation) { warnings.push(`Fila sin denominación omitida en ${sheetName}.`); continue }
      rows.push({ sheet: sheetName, designation, manufacturer: text(values.Fabricante), values, sourceFile, dataStatus: 'extracted-unverified' })
      sheets[sheetName]++
    }
  }
  if (!rows.length) warnings.push('No se han importado registros. Comprueba que el libro utiliza las hojas y cabeceras esperadas.')
  return { rows, sheets, warnings }
}
