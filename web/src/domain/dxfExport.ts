import type { AngularDimension, Dimension, Entity, Layer, Point, Project } from './model'
import { angularDimensionSweep, dimensionChainSegments, dimensionLabel, dimensionOffsetPoints } from './dimensions'

type Pair = [number, string]
const pair = (code: number, value: string | number): Pair => [code, String(value)]
const ascii = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?').replace(/[\\<>;]/g, ' ')
const layerName = (layer: Layer | undefined, id: string) => ascii((layer?.name || id).replace(/\s+/g, '_')).slice(0, 31) || '0'
const pointPairs = (point: Point): Pair[] => [pair(10, point.x), pair(20, point.y), pair(30, 0)]
const lineEntity = (start: Point, end: Point, layer: string): Pair[] => [pair(0, 'LINE'), pair(8, layer), ...pointPairs(start), pair(11, end.x), pair(21, end.y), pair(31, 0)]
const textEntity = (point: Point, text: string, height: number, layer: string): Pair[] => [pair(0, 'TEXT'), pair(8, layer), ...pointPairs(point), pair(40, height), pair(1, ascii(text)), pair(50, 0)]
const rectangleEntities = (x: number, y: number, width: number, height: number, layer: string): Pair[][] => {
  const a = { x, y }, b = { x: x + width, y }, c = { x: x + width, y: y + height }, d = { x, y: y + height }
  return [[a,b],[b,c],[c,d],[d,a]].map(([start,end]) => lineEntity(start,end,layer))
}

// Proper DXF DIMENSION entity for linear dimensions
let dimensionBlockCounter = 0
function linearDimensionEntity(dimension: Dimension, layer: string): { dimension: Pair[]; block: Pair[][] } {
  dimensionBlockCounter++
  const blockName = `*D${dimensionBlockCounter}`
  const offset = dimensionOffsetPoints(dimension)
  const mid = { x: (offset.start.x + offset.end.x) / 2, y: (offset.start.y + offset.end.y) / 2 }
  const text = dimension.label?.trim() || dimensionLabel(dimension)
  const textHeight = Math.max(50, Math.min(150, Math.hypot(dimension.end.x - dimension.start.x, dimension.end.y - dimension.start.y) * .04))
  
  // DIMENSION entity
  const dimEntity: Pair[] = [
    pair(0, 'DIMENSION'),
    pair(2, blockName),
    pair(8, layer),
    pair(10, mid.x), pair(20, mid.y), pair(30, 0), // definition point (dim line)
    pair(11, mid.x), pair(21, mid.y), pair(31, 0), // text midpoint
    pair(12, mid.x), pair(22, mid.y), pair(32, 0), // text insertion point
    pair(13, dimension.start.x), pair(23, dimension.start.y), pair(33, 0), // def point 1
    pair(14, dimension.end.x), pair(24, dimension.end.y), pair(34, 0), // def point 2
    pair(70, 1), // dimension type: aligned
    pair(1, ascii(text)), // text override
    pair(3, 'RES'), // dimstyle
  ]
  
  // Block geometry (visual representation)
  const blockEntities: Pair[][] = [
    // Extension lines
    lineEntity(dimension.start, offset.start, layer),
    lineEntity(dimension.end, offset.end, layer),
    // Dimension line
    lineEntity(offset.start, offset.end, layer),
    // Arrows (simplified)
    lineEntity(offset.start, { x: offset.start.x + 50, y: offset.start.y + 25 }, layer),
    lineEntity(offset.start, { x: offset.start.x + 50, y: offset.start.y - 25 }, layer),
    lineEntity(offset.end, { x: offset.end.x - 50, y: offset.end.y + 25 }, layer),
    lineEntity(offset.end, { x: offset.end.x - 50, y: offset.end.y - 25 }, layer),
    // Text
    textEntity(mid, text, textHeight, layer),
  ]
  
  return { dimension: dimEntity, block: blockEntities }
}

function angularDimensionEntity(dimension: AngularDimension, layer: string): { dimension: Pair[]; block: Pair[][] } {
  dimensionBlockCounter++
  const blockName = `*D${dimensionBlockCounter}`
  const { startAngle, endAngle, sweep, degrees } = angularDimensionSweep(dimension)
  const start = sweep >= 0 ? startAngle : endAngle
  const end = sweep >= 0 ? endAngle : startAngle
  const midAngle = startAngle + sweep / 2
  const labelPoint = { x: dimension.vertex.x + Math.cos(midAngle) * dimension.radiusMm * 1.15, y: dimension.vertex.y + Math.sin(midAngle) * dimension.radiusMm * 1.15 }
  const text = dimension.label?.trim() || `${degrees.toFixed(1)} deg`
  const textHeight = Math.max(50, Math.min(150, dimension.radiusMm * .15))
  
  const dimEntity: Pair[] = [
    pair(0, 'DIMENSION'),
    pair(2, blockName),
    pair(8, layer),
    pair(10, dimension.vertex.x), pair(20, dimension.vertex.y), pair(30, 0),
    pair(11, labelPoint.x), pair(21, labelPoint.y), pair(31, 0),
    pair(12, labelPoint.x), pair(22, labelPoint.y), pair(32, 0),
    pair(13, dimension.start.x), pair(23, dimension.start.y), pair(33, 0),
    pair(14, dimension.end.x), pair(24, dimension.end.y), pair(34, 0),
    pair(15, dimension.vertex.x), pair(25, dimension.vertex.y), pair(35, 0), // center point for angular
    pair(70, 2), // dimension type: angular
    pair(1, ascii(text)),
    pair(3, 'RES'),
    pair(50, start * 180 / Math.PI),
    pair(51, end * 180 / Math.PI),
  ]
  
  const blockEntities: Pair[][] = [
    lineEntity(dimension.vertex, dimension.start, layer),
    lineEntity(dimension.vertex, dimension.end, layer),
    [pair(0,'ARC'),pair(8,layer),...pointPairs(dimension.vertex),pair(40,dimension.radiusMm),pair(50,start*180/Math.PI < 0 ? start*180/Math.PI+360 : start*180/Math.PI),pair(51,end*180/Math.PI < 0 ? end*180/Math.PI+360 : end*180/Math.PI)],
    textEntity(labelPoint, text, textHeight, layer),
  ]
  
  return { dimension: dimEntity, block: blockEntities }
}

function entityGeometry(entity: Entity, layer: string): { entities: Pair[][]; blocks: Pair[][][] } {
  if (entity.type === 'wall') return { entities: [lineEntity(entity.start, entity.end, layer)], blocks: [] }
  if (entity.type === 'dimension') {
    const { dimension, block } = linearDimensionEntity(entity, layer)
    return { entities: [dimension], blocks: [block] }
  }
  if (entity.type === 'angularDimension') {
    const { dimension, block } = angularDimensionEntity(entity, layer)
    return { entities: [dimension], blocks: [block] }
  }
  if (entity.type === 'dimensionChain') {
    const allEntities: Pair[][] = []
    const allBlocks: Pair[][][] = []
    for (const segment of dimensionChainSegments(entity)) {
      const { dimension, block } = linearDimensionEntity(segment, layer)
      allEntities.push(dimension)
      allBlocks.push(block)
    }
    return { entities: allEntities, blocks: allBlocks }
  }
  if (entity.type === 'rackSystem') {
    const entities = entity.parts.flatMap(part => {
      if (part.kind === 'diagonal' && part.axis) return [lineEntity({ x: entity.bounds.x + part.axis.start.x, y: entity.bounds.y + part.axis.start.y }, { x: entity.bounds.x + part.axis.end.x, y: entity.bounds.y + part.axis.end.y }, layer)]
      return rectangleEntities(entity.bounds.x + part.x, entity.bounds.y + part.y, Math.max(1, part.width), Math.max(1, part.depth), layer)
    })
    return { entities, blocks: [] }
  }
  if ('bounds' in entity) return { entities: rectangleEntities(entity.bounds.x, entity.bounds.y, entity.bounds.width, entity.bounds.height, layer), blocks: [] }
  return { entities: [], blocks: [] }
}

export function projectToDxf(project: Project): string {
  dimensionBlockCounter = 0
  const visibleLayers = project.layers.filter(layer => layer.visible)
  const layerById = new Map(visibleLayers.map(layer => [layer.id, layer]))
  const entities = project.entities.filter(entity => layerById.has(entity.layerId))
  const layerRecords: Pair[][] = visibleLayers.map(layer => [
    pair(0,'LAYER'),pair(2,layerName(layer,layer.id)),pair(70,0),pair(62,7),pair(6,'CONTINUOUS'),
  ])
  
  const allEntities: Pair[][] = []
  const allBlocks: Pair[][][] = []
  for (const entity of entities) {
    const result = entityGeometry(entity, layerName(layerById.get(entity.layerId), entity.layerId))
    allEntities.push(...result.entities)
    allBlocks.push(...result.blocks)
  }
  
  // Build BLOCK records
  const blockRecords: Pair[] = []
  for (let i = 0; i < allBlocks.length; i++) {
    const blockName = `*D${i + 1}`
    blockRecords.push(
      pair(0, 'BLOCK'),
      pair(2, blockName),
      pair(8, '0'),
      pair(10, 0), pair(20, 0), pair(30, 0),
      ...allBlocks[i].flat(),
      pair(0, 'ENDBLK'),
    )
  }
  
  const records: Pair[] = [
    pair(0,'SECTION'),pair(2,'HEADER'),
    pair(9,'$ACADVER'),pair(1,'AC1015'),
    pair(9,'$INSUNITS'),pair(70,4),
    pair(9,'$MEASUREMENT'),pair(70,1),
    pair(0,'ENDSEC'),
    pair(0,'SECTION'),pair(2,'TABLES'),
    pair(0,'TABLE'),pair(2,'LTYPE'),pair(70,1),
    pair(0,'LTYPE'),pair(2,'CONTINUOUS'),pair(70,0),pair(3,'Solid line'),pair(72,65),pair(73,0),pair(40,0),
    pair(0,'ENDTAB'),
    pair(0,'TABLE'),pair(2,'LAYER'),pair(70,layerRecords.length),
    ...layerRecords.flat(),
    pair(0,'ENDTAB'),
    // DIMSTYLE table
    pair(0,'TABLE'),pair(2,'DIMSTYLE'),pair(70,1),
    pair(0,'DIMSTYLE'),pair(2,'RES'),pair(70,0),
    pair(3,'RES'), // description
    pair(40,1), // dimscale
    pair(41,0.7), // dimsep
    pair(42,0.35), // dimtxt (text height factor)
    pair(43,0.18), // dimasin (arrow size)
    pair(44,0.625), // dimasz (arrow size)
    pair(45,0.25), // dimtxt direction
    pair(46,0.1), // dimtad
    pair(47,0), // dimzin
    pair(48,0), // dimtol
    pair(49,1), // dimtih
    pair(50,0), // dimtoh
    pair(51,0), // dimtofl
    pair(52,1), // dimtvp
    pair(53,0), // dimtfac
    pair(54,0), // dimgap
    pair(140,0.7), // dimtxsty
    pair(170,0), // dimunit
    pair(171,2), // dimdec
    pair(172,0), // dimtdec
    pair(173,1), // dimin
    pair(174,0), // dimazin
    pair(275,0), // dimfrac
    pair(276,0), // dimfit
    pair(277,0), // dimfracln
    pair(0,'ENDTAB'),pair(0,'ENDSEC'),
    // BLOCKS section
    pair(0,'SECTION'),pair(2,'BLOCKS'),
    ...blockRecords,
    pair(0,'ENDSEC'),
    pair(0,'SECTION'),pair(2,'ENTITIES'),
    ...allEntities.flat(),
    pair(0,'ENDSEC'),pair(0,'EOF'),
  ]
  return records.map(([code,value]) => `${code}\n${value}`).join('\n') + '\n'
}
