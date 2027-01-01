import { describe, expect, it } from 'vitest'
import { convertAppProject, carryOverTwinRecords, isAppProject } from './appProjectImport'
import type { RackSystem } from '../domain/model'

/** Fixture INVENTADO: ningún dato de cliente ni plano real. */
function fixture(objects: unknown[]) {
  return { app: 'warehouse-cad', version: 1, name: 'Almacén de prueba', units: 'metric', objects }
}

function racks(project: ReturnType<typeof convertAppProject>['project']): RackSystem[] {
  return project.entities.filter((e): e is RackSystem => e.type === 'rackSystem')
}

describe('importador app/ -> web/', () => {
  it('detecta el formato warehouse-cad', () => {
    expect(isAppProject(fixture([]))).toBe(true)
    expect(isAppProject({ schemaVersion: 1 })).toBe(false)
    expect(isAppProject(null)).toBe(false)
  })

  it('convierte muro, pilar, zona y puerta con Y reflejada y centro->esquina', () => {
    const { project, converted } = convertAppProject(fixture([
      { id: 'w1', type: 'wall', x1: 0, y1: 1000, x2: 10000, y2: 1000, thick: 200 },
      { id: 'c1', type: 'column', x: 5000, y: 3000, size: 400 },
      { id: 'z1', type: 'zone', x: 5000, y: 5000, w: 10000, h: 8000, kind: 'storage', name: 'Almacenaje' },
      { id: 'd1', type: 'door', x: 2000, y: 1000, kind: 'door', w: 900, rot: 0, label: 'P1', wallT: 220 },
    ]))
    expect(converted).toBe(4)
    const wall = project.entities.find(e => e.id === 'w1')
    expect(wall?.type).toBe('wall')
    if (wall?.type === 'wall') {
      expect(wall.start).toEqual({ x: 0, y: -1000 })
      expect(wall.end).toEqual({ x: 10000, y: -1000 })
    }
    const col = project.entities.find(e => e.id === 'c1')
    if (col?.type === 'column') {
      expect(col.bounds).toEqual({ x: 4800, y: -3200, width: 400, height: 400 })
    } else throw new Error('pilar no convertido')
    const zone = project.entities.find(e => e.id === 'z1')
    if (zone?.type === 'zone') {
      expect(zone.bounds.x).toBe(0)
      expect(zone.bounds.y).toBe(-9000)
      expect(zone.purpose).toBe('storage')
    } else throw new Error('zona no convertida')
  })

  it('rack girado 90°: el centro se conserva y el bounds se intercambia', () => {
    const { project, warnings } = convertAppProject(fixture([
      {
        id: 'r90', type: 'rack', x: 10000, y: 2000, rot: 90, name: 'R90', kind: 'selective',
        bays: 3, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 4, levelH: 1500,
        cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo',
        codigo: '', perBay: 2, palletD: 1200,
      },
    ]))
    expect(warnings).toEqual([])
    const [sys] = racks(project)
    expect(sys).toBeTruthy()
    // Sin girar: ancho = 3*2700+post(90)=8190, alto = 1100+90=1190.
    // Girado 90°: se intercambian. Centro web = (10000, -2000).
    expect(sys.bounds.width).toBe(1190)
    expect(sys.bounds.height).toBe(8190)
    expect(sys.bounds.x + sys.bounds.width / 2).toBeCloseTo(10000)
    expect(sys.bounds.y + sys.bounds.height / 2).toBeCloseTo(-2000)
    expect(sys.rotationDeg).toBe(90)
    // levels=4 en app/ incluye suelo -> 3 niveles de larguero.
    expect(sys.levels).toBe(3)
    expect(sys.parts.some(p => p.kind === 'beam')).toBe(true)
    // Ninguna pieza debe salirse del bounds girado más allá de los pequeños
    // desbordamientos preexistentes de las fábricas (placas/largueros, ≤45 mm
    // también sin girar; piezas locales con origen 0).
    for (const p of sys.parts) {
      expect(p.x).toBeGreaterThanOrEqual(-50)
      expect(p.y).toBeGreaterThanOrEqual(-50)
      expect(p.x + p.width).toBeLessThanOrEqual(sys.bounds.width + 50)
      expect(p.y + p.depth).toBeLessThanOrEqual(sys.bounds.height + 50)
    }
  })

  it('fila doble (rows=2): dos sistemas separados por el flue, centrados en el centro de app/', () => {
    const { project } = convertAppProject(fixture([
      {
        id: 'r2', type: 'rack', x: 0, y: 0, rot: 0, name: 'Doble', kind: 'selective',
        bays: 2, bayW: 2700, depth: 1100, rows: 2, flue: 300, levels: 3, levelH: 1500,
        cotas: '', montante: 4500, obra: 'existente', fabricante: 'MarcaX', modelo: 'ModY',
        material: 'usado', codigo: 'REF-1', perBay: 2, palletD: 1200,
      },
    ]))
    const systems = racks(project)
    expect(systems).toHaveLength(2)
    const [a, b] = systems
    // Con codigo presente el nombre sale del codigo, no del name de app/.
    expect(a.name).toBe('REF-1 · fila 1')
    expect(b.name).toBe('REF-1 · fila 2')
    // Centros a ±(1100+300)/2 = ±700 del centro (0,0) en web/.
    const cyA = a.bounds.y + a.bounds.height / 2
    const cyB = b.bounds.y + b.bounds.height / 2
    expect(cyA).toBeCloseTo(-700)
    expect(cyB).toBeCloseTo(700)
    expect(Math.abs(cyB - cyA)).toBeCloseTo(1400)
    // Datos de origen conservados en ambos (no solo aviso).
    expect(a.appOrigin).toEqual({ codigo: 'REF-1', fabricante: 'MarcaX', modelo: 'ModY', material: 'usado', obra: 'existente' })
    expect(b.appOrigin).toEqual(a.appOrigin)
    // montante = altura del bastidor.
    expect(a.heightMm).toBe(4500)
  })

  it('fila doble girada (0/90/180/270): la separación va en el eje correcto y sin solape', () => {
    // depth=1100, flue=100 -> separación entre centros = 1200.
    // rot 0/180: filas separadas en Y (misma x). rot 90/270: en X (misma y).
    const mk = (rot: number) => fixture([
      {
        id: 'rd', type: 'rack', x: 10000, y: 20000, rot, name: '', kind: 'selective',
        bays: 2, bayW: 2700, depth: 1100, rows: 2, flue: 100, levels: 3, levelH: 1500,
        cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo',
        codigo: 'EST-90', perBay: 2, palletD: 1200,
      },
    ])
    const center = (s: RackSystem) => ({ x: s.bounds.x + s.bounds.width / 2, y: s.bounds.y + s.bounds.height / 2 })
    const overlaps = (a: RackSystem, b: RackSystem) =>
      a.bounds.x < b.bounds.x + b.bounds.width && b.bounds.x < a.bounds.x + a.bounds.width &&
      a.bounds.y < b.bounds.y + b.bounds.height && b.bounds.y < a.bounds.y + a.bounds.height

    for (const rot of [0, 90, 180, 270]) {
      const systems = racks(convertAppProject(mk(rot)).project)
      expect(systems).toHaveLength(2)
      const [a, b] = systems
      const ca = center(a)
      const cb = center(b)
      // El centro del conjunto sigue siendo el centro de app/ (10000, -20000).
      expect((ca.x + cb.x) / 2).toBeCloseTo(10000)
      expect((ca.y + cb.y) / 2).toBeCloseTo(-20000)
      if (rot === 90 || rot === 270) {
        // Signo según el sentido de giro (mismo que rotateRackParts):
        // rot=90: fila1 a la derecha; rot=270: fila1 a la izquierda.
        expect(Math.abs(cb.x - ca.x)).toBeCloseTo(1200)
        expect(cb.y).toBeCloseTo(ca.y)
      } else {
        expect(Math.abs(cb.y - ca.y)).toBeCloseTo(1200)
        expect(cb.x).toBeCloseTo(ca.x)
      }
      expect(overlaps(a, b)).toBe(false)
      // Nombre desde codigo (no 'R'), con sufijo de fila.
      expect(a.name).toBe('EST-90 · fila 1')
      expect(b.name).toBe('EST-90 · fila 2')
      expect(a.rotationDeg).toBe(rot || undefined)
    }

    // Caso exacto reportado: rot=90 -> centros en x=9400 y x=10600, misma y.
    const systems90 = racks(convertAppProject(mk(90)).project)
    const xs = systems90.map(s => center(s).x).sort((x, y) => x - y)
    expect(xs[0]).toBeCloseTo(9400)
    expect(xs[1]).toBeCloseTo(10600)
    expect(center(systems90[0]).y).toBeCloseTo(center(systems90[1]).y)
  })

  it('sin codigo usa name; sin ninguno, R', () => {
    const base = { type: 'rack', x: 0, y: 0, rot: 0, kind: 'selective', bays: 1, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', perBay: 2, palletD: 1200 }
    expect(racks(convertAppProject(fixture([{ ...base, id: 'a', name: 'Pasillo 1', codigo: '' }])).project)[0].name).toBe('Pasillo 1')
    expect(racks(convertAppProject(fixture([{ ...base, id: 'b', name: '', codigo: '' }])).project)[0].name).toBe('R')
    expect(racks(convertAppProject(fixture([{ ...base, id: 'c', name: 'Pasillo 1', codigo: 'EST-7' }])).project)[0].name).toBe('EST-7')
  })

  it('cotas desiguales: se conservan como alturas reales, no se uniforman', () => {
    const { project } = convertAppProject(fixture([
      {
        id: 'rc', type: 'rack', x: 0, y: 0, rot: 0, name: 'Cotas', kind: 'selective',
        bays: 1, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 5, levelH: 1500,
        cotas: '1500; 2900; 5100', montante: 0, obra: 'nueva', fabricante: '', modelo: '',
        material: 'nuevo', codigo: '', perBay: 2, palletD: 1200,
      },
    ]))
    const [sys] = racks(project)
    expect(sys.beamLevelHeightsMm).toEqual([1500, 2900, 5100])
    expect(sys.levels).toBe(3)
    // Altura de bastidor de app/: max(cotas)+700.
    expect(sys.heightMm).toBe(5800)
    const beamZs = [...new Set(sys.parts.filter(p => p.kind === 'beam').map(p => p.z))].sort((x, y) => x - y)
    expect(beamZs).toEqual([1500, 2900, 5100])
  })

  it('sin cotas: niveles de larguero = levels - 1 (levels incluye el suelo)', () => {
    const { project } = convertAppProject(fixture([
      {
        id: 'rn', type: 'rack', x: 0, y: 0, rot: 0, name: 'Normal', kind: 'selective',
        bays: 1, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 4, levelH: 1500,
        cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo',
        codigo: '', perBay: 2, palletD: 1200,
      },
    ]))
    const [sys] = racks(project)
    expect(sys.levels).toBe(3)
    expect(sys.beamLevelHeightsMm).toBeUndefined()
    expect(sys.heightMm).toBe(6000) // 4 * 1500, como en app/
  })

  it('mobile y shelving NO se convierten a otro tipo: se avisan', () => {
    const { project, warnings, skipped } = convertAppProject(fixture([
      { id: 'm1', type: 'rack', x: 0, y: 0, rot: 0, name: 'Móvil', kind: 'mobile', bays: 2, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', codigo: '', perBay: 2, palletD: 1200 },
      { id: 's1', type: 'rack', x: 5000, y: 0, rot: 0, name: 'Picking', kind: 'shelving', bays: 2, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', codigo: '', perBay: 2, palletD: 1200 },
    ]))
    expect(racks(project)).toHaveLength(0)
    expect(skipped).toBe(2)
    expect(warnings).toHaveLength(2)
    expect(warnings[0].message).toContain('bases móviles')
    expect(warnings[1].message).toContain('picking manual')
  })

  it('rotación no múltiplo de 90° no se convierte; arrow/text se avisan', () => {
    const { project, warnings, converted } = convertAppProject(fixture([
      { id: 'rr', type: 'rack', x: 0, y: 0, rot: 45, name: 'Girado', kind: 'selective', bays: 1, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', codigo: '', perBay: 2, palletD: 1200 },
      { id: 'a1', type: 'arrow', x1: 0, y1: 0, x2: 1000, y2: 0 },
      { id: 't1', type: 'text', x: 0, y: 0, text: 'Hola', h: 400, rot: 0 },
    ]))
    expect(converted).toBe(0)
    expect(racks(project)).toHaveLength(0)
    expect(warnings.map(w => w.type)).toEqual(['rack', 'arrow', 'text'])
  })

  it('al reimportar un plano actualizado, los registros se trasladan y reemparejan por clave semántica', () => {
    const plan = (bays: number) => fixture([
      { id: 'rk', type: 'rack', x: 0, y: 0, rot: 0, name: 'RK', kind: 'selective', bays, bayW: 2700, depth: 1100, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', codigo: '', perBay: 2, palletD: 1200 },
    ])
    const first = convertAppProject(plan(2)).project
    const sys = racks(first)[0]
    const beam = sys.parts.find(part => part.kind === 'beam')!
    sys.damageObservations = [
      { id: 'o1', partId: beam.id, partSemanticKey: beam.semanticKey, partKind: 'beam', damageCode: 'DF', measurementMm: 10, description: 'Inventado', inspectorName: 'A', detectedDate: '2027-01-01', status: 'abierto' },
      { id: 'o2', partId: 'part:pieza-ya-no-existente', partSemanticKey: 'clave:inexistente', partKind: 'beam', damageCode: 'DF', measurementMm: 5, description: 'Inventado huérfano', inspectorName: 'A', detectedDate: '2026-12-01', status: 'reparado', repairedDate: '2026-12-20' },
    ]
    sys.inspections = [{ id: 'i1', systemId: sys.id, inspectionType: 'visual', inspectorName: 'A', inspectionDate: '2027-01-01', nextInspectionDate: '2027-07-01', findings: [], status: 'completada' }]
    // Plano actualizado: mismo id de rack, distinto nº de bahías.
    const updated = convertAppProject(plan(3)).project
    const { project, orphanedSystems, orphanedObservations } = carryOverTwinRecords(updated, first)
    const next = racks(project)[0]
    expect(orphanedSystems).toHaveLength(0)
    expect(next.damageObservations).toHaveLength(2) // nada se borra
    expect(orphanedObservations).toBe(1) // la de la pieza inexistente queda en historial
    const carried = next.damageObservations!.find(o => o.id === 'o1')!
    expect(next.parts.some(part => part.id === carried.partId)).toBe(true)
    expect(carried.partSemanticKey).toBe(beam.semanticKey)
    expect(next.inspections).toHaveLength(1)
    expect(next.inspections![0].systemId).toBe(next.id)
  })

  it('drive-in/push-back/flow usan depth como fondo total; cantilever y mezzanine tienen equivalente', () => {
    const base = { rot: 0, rows: 1, flue: 0, levels: 3, levelH: 1500, cotas: '', montante: 0, obra: 'nueva', fabricante: '', modelo: '', material: 'nuevo', codigo: '', perBay: 2, palletD: 1200 }
    const { project, warnings } = convertAppProject(fixture([
      { id: 'di', type: 'rack', x: 0, y: 0, name: 'DI', kind: 'drivein', bays: 2, bayW: 2700, depth: 6000, ...base },
      { id: 'pb', type: 'rack', x: 10000, y: 0, name: 'PB', kind: 'pushback', bays: 2, bayW: 2700, depth: 5000, ...base },
      { id: 'fl', type: 'rack', x: 20000, y: 0, name: 'FL', kind: 'flow', bays: 2, bayW: 2700, depth: 4500, ...base },
      { id: 'ct', type: 'rack', x: 30000, y: 0, name: 'CT', kind: 'cantilever', bays: 2, bayW: 2700, depth: 1100, ...base },
      { id: 'mz', type: 'rack', x: 40000, y: 0, name: 'MZ', kind: 'mezzanine', bays: 2, bayW: 2700, depth: 4000, ...base },
    ]))
    const systems = racks(project)
    expect(systems.map(s => s.typology)).toEqual(['drive-in', 'push-back', 'pallet-live', 'cantilever', 'mezzanine'])
    expect(systems[0].depthMm).toBe(6000)
    expect(systems[1].depthMm).toBe(5000)
    expect(systems[2].depthMm).toBe(4500)
    expect(warnings.some(w => w.message.includes('pallet-live'))).toBe(true)
  })
})
