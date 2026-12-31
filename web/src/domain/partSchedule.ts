import type { RackPart } from './model'

const KIND_LABELS: Record<RackPart['kind'], string> = {
  upright: 'Montante',
  beam: 'Larguero',
  diagonal: 'Diagonal',
  horizontal: 'Travesaño',
  basePlate: 'Placa base',
  anchor: 'Anclaje',
  protector: 'Protector',
  pallet: 'Palé',
  connector: 'Conector de larguero (genérico)',
  lockingPin: 'Seguro de larguero (genérico)',
  connectorHook: 'Garra de conector (genérica)',
  cantileverArm: 'Brazó cantiléver',
  cantileverColumn: 'Columna cantiléver',
}

const csvCell = (value: string | number) => {
  const text = String(value)
  return /[",;\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export type PartScheduleRow = {
  kind: RackPart['kind']
  description: string
  quantity: number
  widthMm: number
  depthMm: number
  heightMm: number
}

export function buildPartSchedule(parts: readonly RackPart[]): PartScheduleRow[] {
  const grouped = new Map<string, PartScheduleRow>()
  for (const part of parts) {
    // The schedule groups by component family and nominal dimensions, not by
    // instance labels such as "frame 1/front" or "bay 2/level 3".
    const key = [part.kind, part.width, part.depth, part.height].join('|')
    const row = grouped.get(key)
    if (row) row.quantity += 1
    else grouped.set(key, {
      kind: part.kind,
      description: KIND_LABELS[part.kind],
      quantity: 1,
      widthMm: part.width,
      depthMm: part.depth,
      heightMm: part.height,
    })
  }
  return [...grouped.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.widthMm - b.widthMm || a.depthMm - b.depthMm || a.heightMm - b.heightMm)
}

export function partScheduleToCsv(rows: readonly PartScheduleRow[]): string {
  const header = ['Tipo', 'Descripción', 'Cantidad', 'Ancho (mm)', 'Fondo (mm)', 'Altura (mm)']
  const lines = [header, ...rows.map(row => [row.kind, row.description, row.quantity, row.widthMm, row.depthMm, row.heightMm])]
  return String.fromCharCode(0xfeff) + lines.map(line => line.map(csvCell).join(';')).join('\r\n')
}
