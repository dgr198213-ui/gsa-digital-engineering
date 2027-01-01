import type { RackSystem, Vec3 } from '../domain/model'
import type {
  StructuralModel,
  StructuralNode,
  StructuralElement,
  StructuralAction,
  StructuralCombination,
  ModelContext,
} from '../engines/contracts'

export type StructuralModelIssue = {
  code: string
  message: string
  severity: 'info' | 'warning' | 'error'
  entityIds?: string[]
}

const STEEL_MATERIAL = {
  id: 'steel-generic',
  name: 'Acero genérico S275',
  yieldStrengthMPa: 275,
  elasticModulusMPa: 210000,
  densityKgM3: 7850,
}

const GENERIC_SECTION = {
  id: 'section-generic',
  name: 'Sección genérica',
  areaMm2: 2000,
  inertiaMm4: 8e6,
  sectionModulusMm3: 40000,
}

function vec3ToStructuralNode(id: string, position: Vec3, sourceEntityId?: string): StructuralNode {
  return { id, position: { ...position }, ...(sourceEntityId ? { sourceEntityId } : {}) }
}

/**
 * Builds a 2D structural model from a conventional rack system.
 * The model represents each frame as a portal frame in the elevation plane.
 * This is a simplified representation for preliminary analysis only.
 */
export function buildStructuralModelFromRack(
  system: RackSystem,
  context: ModelContext,
): { model: StructuralModel; issues: StructuralModelIssue[] } {
  const issues: StructuralModelIssue[] = []
  const nodes: StructuralNode[] = []
  const elements: StructuralElement[] = []
  const actions: StructuralAction[] = []
  const combinations: StructuralCombination[] = []
  const assumptions: string[] = [
    'Modelo estructural simplificado basado en geometría paramétrica preliminar.',
    'No incluye detail de uniones, conectores ni efectos de segundo orden.',
    'Los resultados no constituyen certificado ni aprobación normative.',
    'Se asume acero genérico S275 y secciones genéricas sin sifat de fabricante.',
  ]

  if (system.typology !== 'conventional' && system.typology !== 'drive-in' && system.typology !== 'push-back' && system.typology !== 'pallet-live' && system.typology !== 'mezzanine') {
    issues.push({
      code: 'TYPOLOGY_NOT_SUPPORTED',
      message: `La tipología ${system.typology ?? 'convencional'} no está soportada para análisis estructural.`,
      severity: 'warning',
    })
  }

  const post = Math.max(70, system.uprightWidthMm)
  const nodeMap = new Map<string, StructuralNode>()

  function addNode(key: string, position: Vec3, sourcePartId?: string): StructuralNode {
    if (nodeMap.has(key)) return nodeMap.get(key)!
    const node = vec3ToStructuralNode(key, position, sourcePartId)
    nodeMap.set(key, node)
    nodes.push(node)
    return node
  }

  // Create nodes for each frame (upright positions)
  for (let frame = 0; frame <= system.bayCount; frame++) {
    const x = frame * system.bayWidthMm
    // Bottom nodes (base)
    addNode(`frame:${frame + 1}:base:front`, { x, y: system.depthMm - post / 2, z: 0 })
    addNode(`frame:${frame + 1}:base:rear`, { x, y: 0, z: 0 })
    // Top nodes
    addNode(`frame:${frame + 1}:top:front`, { x, y: system.depthMm - post / 2, z: system.heightMm })
    addNode(`frame:${frame + 1}:top:rear`, { x, y: 0, z: system.heightMm })
  }

  // Create column elements (uprights)
  for (let frame = 0; frame <= system.bayCount; frame++) {
    for (const side of ['front', 'rear'] as const) {
      const baseNode = nodeMap.get(`frame:${frame + 1}:base:${side}`)!
      const topNode = nodeMap.get(`frame:${frame + 1}:top:${side}`)!
      elements.push({
        id: `element:column:${frame + 1}:${side}`,
        kind: 'column',
        startNodeId: baseNode.id,
        endNodeId: topNode.id,
        materialId: STEEL_MATERIAL.id,
        sectionId: GENERIC_SECTION.id,
        sourceEntityIds: [system.id],
      })
    }
  }

  // Create beam elements at each level, sharing nodes with the columns so
  // the model is a connected portal frame (auditoría 2027-01-01: antes las
  // vigas tenían nodos propios desconectados y el plano trasero usaba
  // y=post/2 mientras los montantes traseros están en y=0).
  for (let bay = 0; bay < system.bayCount; bay++) {
    for (let level = 0; level < system.levels; level++) {
      const z = (level + 1) * system.heightMm / (system.levels + 1)
      // Front beam: endpoints are nodes on the front columns at this level.
      const leftFront = addNode(`frame:${bay + 1}:level:${level + 1}:front`, { x: bay * system.bayWidthMm, y: system.depthMm - post / 2, z })
      const rightFront = addNode(`frame:${bay + 2}:level:${level + 1}:front`, { x: (bay + 1) * system.bayWidthMm, y: system.depthMm - post / 2, z })
      elements.push({
        id: `element:beam:${bay + 1}:${level + 1}:front`,
        kind: 'beam',
        startNodeId: leftFront.id,
        endNodeId: rightFront.id,
        materialId: STEEL_MATERIAL.id,
        sectionId: GENERIC_SECTION.id,
        sourceEntityIds: [system.id],
      })
      // Rear beam: same convention as rear columns (y=0 plane).
      const leftRear = addNode(`frame:${bay + 1}:level:${level + 1}:rear`, { x: bay * system.bayWidthMm, y: 0, z })
      const rightRear = addNode(`frame:${bay + 2}:level:${level + 1}:rear`, { x: (bay + 1) * system.bayWidthMm, y: 0, z })
      elements.push({
        id: `element:beam:${bay + 1}:${level + 1}:rear`,
        kind: 'beam',
        startNodeId: leftRear.id,
        endNodeId: rightRear.id,
        materialId: STEEL_MATERIAL.id,
        sectionId: GENERIC_SECTION.id,
        sourceEntityIds: [system.id],
      })
    }
  }

  // Apply default loads: pallet loads as point loads on beams
  const palletWeightkg = 500 // Typical loaded pallet weight in kg
  const gravityMs2 = 9.81
  const palletLoadN = palletWeightkg * gravityMs2

  for (let bay = 0; bay < system.bayCount; bay++) {
    for (let level = 0; level < system.levels; level++) {
      for (let pallet = 0; pallet < system.palletsPerLevel; pallet++) {
        actions.push({
          id: `action:pallet:${bay + 1}:${level + 1}:${pallet + 1}`,
          kind: 'point',
          values: { fx: 0, fy: 0, fz: -palletLoadN },
          source: `Palet ${pallet + 1} vano ${bay + 1} nivel ${level + 1}`,
        })
      }
    }
  }

  // Self-weight as distributed load on columns (simplified)
  const columnSelfWeightNPerM = 2.5 // kN/m simplified
  for (const element of elements.filter(e => e.kind === 'column')) {
    actions.push({
      id: `action:selfweight:${element.id}`,
      kind: 'distributed',
      values: { w: -columnSelfWeightNPerM * 1000 }, // N/m
      source: 'Peso propio de montante',
    })
  }

  // Load combinations
  combinations.push({
    id: 'comb:ULS:permanent',
    name: 'ULS Permanentes',
    factors: { 'action:pallet': 1.35, 'action:selfweight': 1.35 },
    limitState: 'ULS',
    standardReference: 'EN 1990 (orientativo)',
  })
  combinations.push({
    id: 'comb:SLS:permanent',
    name: 'SLS Permanentes',
    factors: { 'action:pallet': 1.0, 'action:selfweight': 1.0 },
    limitState: 'SLS',
    standardReference: 'EN 1990 (orientativo)',
  })

  const model: StructuralModel = {
    id: `model:${system.id}`,
    context,
    nodes,
    elements,
    actions,
    combinations,
    assumptions,
  }

  return { model, issues }
}

export { STEEL_MATERIAL, GENERIC_SECTION }
