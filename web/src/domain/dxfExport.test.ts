import { describe, expect, it } from 'vitest'
import { createProject } from './model'
import { projectToDxf } from './dxfExport'

describe('DXF export', () => {
  it('exports plan geometry in millimetres and preserves visible layer names', () => {
    const project = createProject('Warehouse')
    project.entities.push(
      { id:'wall-1', name:'Wall', layerId:'building', type:'wall', start:{x:0,y:0}, end:{x:5000,y:0}, thickness:150 },
      { id:'zone-1', name:'Zone', layerId:'zones', type:'zone', bounds:{x:100,y:200,width:3000,height:2000}, purpose:'Storage' },
    )
    const dxf = projectToDxf(project)
    expect(dxf).toContain('$ACADVER\n1\nAC1015')
    expect(dxf).toContain('$INSUNITS\n70\n4')
    expect(dxf).toContain('LAYER\n70\n4')
    expect(dxf).toContain('LINE')
    expect(dxf).toContain('Edificio')
    expect(dxf).toContain('Zonas')
    expect(dxf).toContain('EOF')
  })

  it('exports dimensions as DIMENSION entities with BLOCK geometry', () => {
    const project = createProject('Dimensions')
    project.entities.push(
      { id:'linear', name:'Linear', layerId:'annotations', type:'dimension', start:{x:0,y:0}, end:{x:3000,y:0}, offsetMm:250 },
      { id:'angle', name:'Angle', layerId:'annotations', type:'angularDimension', vertex:{x:0,y:0}, start:{x:1000,y:0}, end:{x:0,y:1000}, radiusMm:500 },
      { id:'chain', name:'Chain', layerId:'annotations', type:'dimensionChain', points:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1500}], offsetMm:200 },
    )
    const dxf = projectToDxf(project)
    // Should have DIMENSION entities
    expect(dxf).toContain('DIMENSION')
    // Should have DIMSTYLE table
    expect(dxf).toContain('DIMSTYLE')
    expect(dxf).toContain('RES')
    // Should have BLOCKS section
    expect(dxf).toContain('BLOCKS')
    expect(dxf).toContain('BLOCK')
    expect(dxf).toContain('ENDBLK')
    // Should have block references (*D1, *D2, etc.)
    expect(dxf).toMatch(/\*D\d+/)
    // Angular dimension should have ARC in block
    expect(dxf).toContain('ARC')
    // Should have dimension type codes (70 = type)
    expect(dxf).toContain('70\n1') // aligned
    expect(dxf).toContain('70\n2') // angular
  })

  it('does not export entities on hidden layers', () => {
    const project = createProject('Hidden')
    project.layers = project.layers.map(layer => layer.id === 'zones' ? { ...layer, visible:false } : layer)
    project.entities.push({ id:'zone-hidden', name:'Hidden zone', layerId:'zones', type:'zone', bounds:{x:0,y:0,width:1000,height:1000}, purpose:'Hidden' })
    expect(projectToDxf(project)).not.toContain('Hidden_zone')
    expect(projectToDxf(project)).not.toContain('Hidden zone')
  })
})
