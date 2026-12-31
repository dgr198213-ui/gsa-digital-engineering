import { describe, expect, it } from 'vitest'
import { buildPartSchedule, partScheduleToCsv } from './partSchedule'
import type { RackPart } from './model'

const parts: RackPart[] = [
  { id: 'a', name: 'Montante 1 frente', kind: 'upright', x: 0, y: 0, z: 0, width: 90, depth: 90, height: 6000 },
  { id: 'b', name: 'Montante 1 fondo', kind: 'upright', x: 0, y: 1000, z: 0, width: 90, depth: 90, height: 6000 },
  { id: 'c', name: 'Larguero vano 1 nivel 1 frente', kind: 'beam', x: 0, y: 0, z: 1000, width: 2610, depth: 100, height: 120 },
]

describe('parametric part schedule', () => {
  it('groups equal component geometry into quantities', () => {
    const rows = buildPartSchedule(parts)
    expect(rows.find(row => row.kind === 'upright')?.quantity).toBe(2)
    expect(rows.find(row => row.kind === 'beam')?.quantity).toBe(1)
  })

  it('exports semicolon-separated UTF-8 CSV with a BOM', () => {
    const csv = partScheduleToCsv(buildPartSchedule(parts))
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1)).toMatch(/^Tipo;Descripción;Cantidad/)
    expect(csv).toContain('upright;Montante;2;90;90;6000')
  })

  it('quotes only cells containing CSV delimiters, quotes or line breaks', () => {
    const csv = partScheduleToCsv([{
      kind: 'beam',
      description: 'Perfil; especial "A"\nB',
      quantity: 1,
      widthMm: 100,
      depthMm: 50,
      heightMm: 80,
    }])
    expect(csv.slice(1).split('\r\n')[0]).toBe('Tipo;Descripción;Cantidad;Ancho (mm);Fondo (mm);Altura (mm)')
    expect(csv).toContain('"Perfil; especial ""A""\nB"')
  })
})
