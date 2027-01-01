import readXlsxFile, { readSheetNames } from 'read-excel-file'

export type RackLookupSheet = 'Lookup_Largueros_Vigas' | 'Lookup_Montantes_Puntales' | 'Lookup_Arriostramientos_Diag'
export type LookupRow = { sheet: RackLookupSheet; designation: string; manufacturer: string; values: Record<string, string | number | boolean | null>; sourceFile: string; dataStatus: 'extracted-unverified' }
export type LookupImportResult = { rows: LookupRow[]; sheets: Record<RackLookupSheet, number>; warnings: string[] }

const supportedSheets: RackLookupSheet[] = ['Lookup_Largueros_Vigas', 'Lookup_Montantes_Puntales', 'Lookup_Arriostramientos_Diag']
const text = (value: unknown) => value == null ? '' : String(value).trim()
const cellValue = (value: unknown): string | number | boolean | null => {
  if (value instanceof Date) return value.toISOString()
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null
}

/** Tamaño máximo aceptado para un libro de catálogo (10 MiB). */
export const MAX_LOOKUP_WORKBOOK_BYTES = 10 * 1024 * 1024
/** Filas máximas inspeccionadas por hoja; protege frente a libros enormes. */
export const MAX_LOOKUP_ROWS_PER_SHEET = 20000

/**
 * Importa las hojas de lookup conocidas de un libro .xlsx.
 * Sustituye a `xlsx` (SheetJS 0.18.5), afectada por prototype pollution
 * (GHSA-4r6h-8v6p-xvw6) y ReDoS (GHSA-5pgg-2g8v-p4x9) sin corrección en npm,
 * y a ExcelJS, cuyas dependencias transitivas (unzipper/uuid) también
 * presentan avisos. `read-excel-file` solo lee celdas: no ejecuta el libro.
 */
export async function importRackLookupWorkbook(data: ArrayBuffer, sourceFile: string): Promise<LookupImportResult> {
  if (data.byteLength > MAX_LOOKUP_WORKBOOK_BYTES) {
    throw new Error(`El libro supera el tamaño máximo permitido (${MAX_LOOKUP_WORKBOOK_BYTES / (1024 * 1024)} MiB).`)
  }

  const sheetNames = await readSheetNames(data)
  const rows: LookupRow[] = []
  const sheets = Object.fromEntries(supportedSheets.map(name => [name, 0])) as Record<RackLookupSheet, number>
  const warnings: string[] = []

  for (const sheetName of supportedSheets) {
    if (!sheetNames.includes(sheetName)) { warnings.push(`No se encontró la hoja ${sheetName}.`); continue }

    const matrix = await readXlsxFile(data, { sheet: sheetName })
    const capped = matrix.slice(0, MAX_LOOKUP_ROWS_PER_SHEET)
    if (matrix.length > MAX_LOOKUP_ROWS_PER_SHEET) {
      warnings.push(`La hoja ${sheetName} supera ${MAX_LOOKUP_ROWS_PER_SHEET} filas; solo se han inspeccionado las primeras.`)
    }

    const headerIndex = capped.findIndex(row => row.some(cell => text(cell) === 'Denominacion_Lookup'))
    if (headerIndex < 0) { warnings.push(`La hoja ${sheetName} no contiene la cabecera Denominacion_Lookup.`); continue }
    const headers = capped[headerIndex].map(text)

    for (const raw of capped.slice(headerIndex + 1)) {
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
