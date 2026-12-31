import { describe, expect, it } from 'vitest'
import { importDxf } from './dxfImport'

const line = (layer: string, a: number[], b: number[]) => `0\nLINE\n8\n${layer}\n10\n${a[0]}\n20\n${a[1]}\n11\n${b[0]}\n21\n${b[1]}\n`

describe('importDxf', () => {
  it('crea muros y una estantería escalada', () => {
    const text = line('NAVE', [0, 0], [100, 0]) + [[10, 10, 64, 10], [10, 21, 64, 21], [10, 10, 10, 21], [37, 10, 37, 21], [64, 10, 64, 21]].map(([a, b, c, d]) => line('ESTRUCTURA', [a, b], [c, d])).join('')
    const { entities } = importDxf(text, 10)
    expect(entities.map(e => e.type)).toEqual(['wall', 'rackSystem'])
    expect(entities[1]).toMatchObject({ bayCount: 2, bayWidthMm: 2700, depthMm: 1100 })
  })
  it('rechaza un archivo sin capas conocidas', () => { expect(() => importDxf('', 10)).toThrow() })
})
