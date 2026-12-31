import type { Entity, Point, RackSystem, Rect } from './model'

export type DistributionAxis = 'horizontal' | 'vertical'

export type DistributionRule = {
  axis: DistributionAxis
  spacingMm: number
  align: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
}

export type DistributionResult = {
  entities: Entity[]
  movedCount: number
}

function getEntityCenter(entity: Entity): Point {
  if (entity.type === 'wall' || entity.type === 'dimension') {
    return { x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 }
  }
  if (entity.type === 'angularDimension') {
    return { x: (entity.vertex.x + entity.start.x + entity.end.x) / 3, y: (entity.vertex.y + entity.start.y + entity.end.y) / 3 }
  }
  if (entity.type === 'dimensionChain') {
    const xs = entity.points.map(p => p.x)
    const ys = entity.points.map(p => p.y)
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  }
  return { x: entity.bounds.x + entity.bounds.width / 2, y: entity.bounds.y + entity.bounds.height / 2 }
}

function getEntityBounds(entity: Entity): Rect {
  if (entity.type === 'wall' || entity.type === 'dimension') {
    return {
      x: Math.min(entity.start.x, entity.end.x),
      y: Math.min(entity.start.y, entity.end.y),
      width: Math.abs(entity.end.x - entity.start.x),
      height: Math.abs(entity.end.y - entity.start.y),
    }
  }
  if (entity.type === 'angularDimension') {
    const xs = [entity.vertex.x, entity.start.x, entity.end.x]
    const ys = [entity.vertex.y, entity.start.y, entity.end.y]
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    }
  }
  if (entity.type === 'dimensionChain') {
    const xs = entity.points.map(p => p.x)
    const ys = entity.points.map(p => p.y)
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    }
  }
  return entity.bounds
}

function moveEntity(entity: Entity, dx: number, dy: number): Entity {
  if (entity.type === 'wall' || entity.type === 'dimension') {
    return { ...entity, start: { x: entity.start.x + dx, y: entity.start.y + dy }, end: { x: entity.end.x + dx, y: entity.end.y + dy } }
  }
  if (entity.type === 'angularDimension') {
    return {
      ...entity,
      vertex: { x: entity.vertex.x + dx, y: entity.vertex.y + dy },
      start: { x: entity.start.x + dx, y: entity.start.y + dy },
      end: { x: entity.end.x + dx, y: entity.end.y + dy },
    }
  }
  if (entity.type === 'dimensionChain') {
    return { ...entity, points: entity.points.map(p => ({ x: p.x + dx, y: p.y + dy })) }
  }
  return { ...entity, bounds: { ...entity.bounds, x: entity.bounds.x + dx, y: entity.bounds.y + dy } }
}

/**
 * Distributes entities evenly along an axis with configurable spacing.
 * The first entity stays in place; subsequent entities are positioned
 * relative to it with the specified spacing.
 */
export function distributeEntities(entities: Entity[], ids: string[], rule: DistributionRule): DistributionResult {
  const selected = entities.filter(e => ids.includes(e.id))
  if (selected.length < 2) return { entities, movedCount: 0 }

  // Sort by position along the distribution axis
  const sorted = [...selected].sort((a, b) => {
    const ca = getEntityCenter(a)
    const cb = getEntityCenter(b)
    return rule.axis === 'horizontal' ? ca.x - cb.x : ca.y - cb.y
  })

  const idSet = new Set(ids)
  const result = entities.map(entity => {
    if (!idSet.has(entity.id)) return entity
    const index = sorted.findIndex(e => e.id === entity.id)
    if (index === 0) return entity // First entity stays
    
    const prev = sorted[index - 1]
    const prevBounds = getEntityBounds(prev)
    const prevCenter = getEntityCenter(prev)
    const currentBounds = getEntityBounds(entity)
    const currentCenter = getEntityCenter(entity)
    
    let targetCenter: Point
    if (rule.axis === 'horizontal') {
      const prevEdge = rule.align === 'left' ? prevBounds.x + prevBounds.width : rule.align === 'right' ? prevBounds.x : prevCenter.x
      const offset = rule.align === 'left' ? prevEdge + rule.spacingMm + currentBounds.width / 2 - currentCenter.x
        : rule.align === 'right' ? prevEdge - rule.spacingMm - currentBounds.width / 2 - currentCenter.x
        : prevCenter.x + rule.spacingMm + (prevBounds.width + currentBounds.width) / 2 - currentCenter.x
      targetCenter = { x: currentCenter.x + offset, y: currentCenter.y }
    } else {
      const prevEdge = rule.align === 'top' ? prevBounds.y + prevBounds.height : rule.align === 'bottom' ? prevBounds.y : prevCenter.y
      const offset = rule.align === 'top' ? prevEdge + rule.spacingMm + currentBounds.height / 2 - currentCenter.y
        : rule.align === 'bottom' ? prevEdge - rule.spacingMm - currentBounds.height / 2 - currentCenter.y
        : prevCenter.y + rule.spacingMm + (prevBounds.height + currentBounds.height) / 2 - currentCenter.y
      targetCenter = { x: currentCenter.x, y: currentCenter.y + offset }
    }
    
    const dx = targetCenter.x - currentCenter.x
    const dy = targetCenter.y - currentCenter.y
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return entity
    return moveEntity(entity, dx, dy)
  })
  
  return { entities: result, movedCount: sorted.length - 1 }
}

/**
 * Aligns entities to a reference edge or center line.
 */
export function alignEntities(entities: Entity[], ids: string[], axis: DistributionAxis, alignTo: 'min' | 'max' | 'center'): DistributionResult {
  const selected = entities.filter(e => ids.includes(e.id))
  if (selected.length < 2) return { entities, movedCount: 0 }
  
  // Find the reference position
  let refValue: number
  if (alignTo === 'min') {
    refValue = Math.min(...selected.map(e => {
      const b = getEntityBounds(e)
      return axis === 'horizontal' ? b.x : b.y
    }))
  } else if (alignTo === 'max') {
    refValue = Math.max(...selected.map(e => {
      const b = getEntityBounds(e)
      return axis === 'horizontal' ? b.x + b.width : b.y + b.height
    }))
  } else {
    const centers = selected.map(e => {
      const c = getEntityCenter(e)
      return axis === 'horizontal' ? c.x : c.y
    })
    refValue = (Math.min(...centers) + Math.max(...centers)) / 2
  }
  
  const idSet = new Set(ids)
  let movedCount = 0
  const result = entities.map(entity => {
    if (!idSet.has(entity.id)) return entity
    const bounds = getEntityBounds(entity)
    const center = getEntityCenter(entity)
    
    let currentValue: number
    let targetValue: number
    if (axis === 'horizontal') {
      if (alignTo === 'min') { currentValue = bounds.x; targetValue = refValue }
      else if (alignTo === 'max') { currentValue = bounds.x + bounds.width; targetValue = refValue }
      else { currentValue = center.x; targetValue = refValue }
    } else {
      if (alignTo === 'min') { currentValue = bounds.y; targetValue = refValue }
      else if (alignTo === 'max') { currentValue = bounds.y + bounds.height; targetValue = refValue }
      else { currentValue = center.y; targetValue = refValue }
    }
    
    const delta = targetValue - currentValue
    if (Math.abs(delta) < 0.001) return entity
    movedCount++
    return moveEntity(entity, axis === 'horizontal' ? delta : 0, axis === 'vertical' ? delta : 0)
  })
  
  return { entities: result, movedCount }
}

/**
 * Creates a row of rack systems with configurable spacing.
 */
export function createRackRow(
  baseSystem: RackSystem,
  count: number,
  spacingMm: number,
  startX: number,
  startY: number,
  generateId: () => string,
): RackSystem[] {
  const systems: RackSystem[] = []
  const systemWidth = baseSystem.bounds.width
  for (let i = 0; i < count; i++) {
    const x = startX + i * (systemWidth + spacingMm)
    systems.push({
      ...baseSystem,
      id: generateId(),
      name: `${baseSystem.name} ${i + 1}`,
      bounds: { ...baseSystem.bounds, x, y: startY },
    })
  }
  return systems
}
