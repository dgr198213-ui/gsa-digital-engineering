import { describe, it, expect } from 'vitest'
import { createProject } from '../domain/model'
import { createConventionalRack } from '../domain/rackSystem'
import { parseProject, serializeProject } from './projectJson'

describe('RES project persistence', () => {
  it('round-trips an independently editable rack component', () => {
    const project = createProject('Test')
    project.entities.push({ id: 'beam-1', name: 'Larguero 1', layerId: 'equipment', type: 'rackComponent', componentKind: 'beam', bounds: { x: 0, y: 4000, width: 2700, height: 100 }, thicknessMm: 80 })
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('round-trips a complete parametric conventional rack system', () => {
    const project = createProject('System')
    project.entities.push(createConventionalRack({ x: 1000, y: 2000, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000, levels: 4, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000, uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true }, 'sys-1'))
    const system = project.entities[0]
    expect(system.type === 'rackSystem' && system.parts.some(part => part.kind === 'beam') && system.parts.some(part => part.kind === 'upright') && system.parts.some(part => part.kind === 'diagonal')).toBe(true)
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('round-trips manual parametric overrides and intentionally suppressed parts', () => {
    const project = createProject('Rack overrides')
    const rack = createConventionalRack({ x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000, levels: 4, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000, uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true }, 'sys-overrides')
    rack.partOverrides = [{ semanticKey: 'bay:1:level:1:beam:front', patch: { x: 1250, name: 'Larguero editado' } }]
    rack.suppressedPartKeys = ['bay:1:level:1:pallet:1']
    project.entities.push(rack)
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('migrates legacy conventional racks to connector assemblies without shifting their origin', () => {
    const project = createProject('Legacy rack geometry')
    const rack = createConventionalRack({ x: 1000, y: 2000, bayCount: 1, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000, levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000, uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: false }, 'legacy-rack')
    const legacy = { ...rack, parts: rack.parts.filter(part => !['connector','connectorHook','lockingPin'].includes(part.kind)).map(({ sectionProfile, connections, ...part }) => part) }
    project.entities.push(legacy)
    const imported = parseProject(serializeProject(project))
    const migrated = imported.entities.find(entity => entity.type === 'rackSystem')
    expect(migrated?.type).toBe('rackSystem')
    if (migrated?.type !== 'rackSystem') return
    expect(migrated.bounds.x).toBe(rack.bounds.x)
    expect(migrated.bounds.y).toBe(rack.bounds.y)
    expect(migrated.parts.some(part => part.kind === 'connector')).toBe(true)
    expect(migrated.parts.some(part => part.kind === 'connectorHook')).toBe(true)
    expect(migrated.parts.some(part => part.kind === 'lockingPin')).toBe(true)
    expect(migrated.parts.find(part => part.kind === 'upright')?.sectionProfile?.shape).toBe('c-channel')
  })
  it('adds the annotation layer when importing a legacy project without it', () => {
    const project = createProject('Legacy project')
    project.layers = project.layers.filter(layer => layer.id !== 'annotations')
    const imported = parseProject(serializeProject(project))
    expect(imported.layers.some(layer => layer.id === 'annotations' && layer.name === 'Cotas')).toBe(true)
  })

  it('round-trips persistent 2D dimensions', () => {
    const project = createProject('Dimensioned layout')
    project.entities.push({
      id: 'dimension-1', name: 'Cota 3000', layerId: 'annotations', type: 'dimension',
      start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, offsetMm: 250,
    })
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('round-trips angular and chained dimensions', () => {
    const project = createProject('Dimension types')
    project.entities.push(
      { id:'angle-1', name:'Ángulo', layerId:'annotations', type:'angularDimension', vertex:{x:0,y:0}, start:{x:1000,y:0}, end:{x:0,y:1000}, radiusMm:500 },
      { id:'chain-1', name:'Cadena', layerId:'annotations', type:'dimensionChain', points:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1500}], offsetMm:200 },
    )
    expect(parseProject(serializeProject(project))).toEqual(project)
  })

  it('rejects invalid angular dimensions and dimension chains', () => {
    const project = createProject('Invalid dimension types')
    project.entities.push(
      { id:'angle-bad', name:'Ángulo', layerId:'annotations', type:'angularDimension', vertex:{x:0,y:0}, start:{x:1000,y:0}, end:{x:0,y:1000}, radiusMm:0 },
    )
    expect(() => parseProject(serializeProject(project))).toThrow('La cota angular contiene puntos, radio o texto no válidos.')
    project.entities[0] = { id:'chain-bad', name:'Cadena', layerId:'annotations', type:'dimensionChain', points:[{x:0,y:0}], offsetMm:200 }
    expect(() => parseProject(serializeProject(project))).toThrow('La cadena de cotas contiene puntos o desfase no válidos.')
  })

  it('rejects dimensions with invalid geometry', () => {
    const project = createProject('Invalid dimension')
    project.entities.push({
      id: 'dimension-1', name: 'Cota', layerId: 'annotations', type: 'dimension',
      start: { x: 0, y: 0 }, end: { x: Number.NaN, y: 0 }, offsetMm: 200,
    })
    expect(() => parseProject(serializeProject(project))).toThrow('La cota contiene puntos, desfase o texto no válidos.')
  })

  it('rejects layer records without valid visibility and lock flags', () => {
    const project = createProject('Invalid layer')
    const raw = serializeProject(project).replace('"visible": true', '"visible": "yes"')
    expect(() => parseProject(raw)).toThrow('El proyecto contiene una capa no válida.')
  })

  it('rejects rack components with invalid dimensions', () => {
    const project = createProject('Invalid')
    project.entities.push({ id: 'anchor-1', name: 'Anclaje', layerId: 'equipment', type: 'rackComponent', componentKind: 'anchor', bounds: { x: 0, y: 0, width: -10, height: 40 }, thicknessMm: 20 })
    expect(() => parseProject(serializeProject(project))).toThrow('El componente de estantería contiene parámetros no válidos.')
  })

  it('rejects unknown rack component kinds', () => {
    const project = createProject('Invalid kind')
    project.entities.push({ id: 'part-1', name: 'Pieza', layerId: 'equipment', type: 'rackComponent', componentKind: 'beam', bounds: { x: 0, y: 0, width: 100, height: 50 }, thicknessMm: 10 })
    const raw = serializeProject(project).replace('"componentKind": "beam"', '"componentKind": "unknown"')
    expect(() => parseProject(raw)).toThrow('El componente de estantería contiene parámetros no válidos.')
  })
})
