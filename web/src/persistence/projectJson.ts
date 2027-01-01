import type { Project } from '../domain/model'
import { regenerateRackSystem } from '../domain/rackSystem'

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2)
}

export function parseProject(raw: string): Project {
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('El archivo no contiene un objeto de proyecto.')
  const project = value as Partial<Project>
  if (
    project.schemaVersion !== 1 ||
    project.units !== 'mm' ||
    typeof project.id !== 'string' ||
    typeof project.name !== 'string' ||
    !Array.isArray(project.layers) ||
    !Array.isArray(project.entities)
  ) {
    throw new Error('Formato no compatible. Se requiere un proyecto RES v1 con unidades en milímetros.')
  }

  const validTypes = new Set(['wall', 'dimension', 'angularDimension', 'dimensionChain', 'column', 'door', 'zone', 'rackBay', 'rackFrame', 'rackComponent', 'rackSystem'])
  const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
  const validBounds = (bounds: unknown) => {
    if (!bounds || typeof bounds !== 'object') return false
    const rect = bounds as Record<string, unknown>
    return ['x', 'y', 'width', 'height'].every(key => isFiniteNumber(rect[key])) && (rect.width as number) > 0 && (rect.height as number) > 0
  }
  for (const entity of project.entities) {
    if (
      !entity ||
      typeof entity !== 'object' ||
      !validTypes.has((entity as { type?: string }).type ?? '') ||
      typeof (entity as { id?: string }).id !== 'string'
    ) {
      throw new Error('El proyecto contiene una entidad no válida.')
    }
    const item = entity as Record<string, unknown>
    if (item.type === 'dimension') {
      const validPoint = (point: unknown) => !!point && typeof point === 'object' && isFiniteNumber((point as Record<string, unknown>).x) && isFiniteNumber((point as Record<string, unknown>).y)
      if (!validPoint(item.start) || !validPoint(item.end) || !isFiniteNumber(item.offsetMm) || (item.label !== undefined && typeof item.label !== 'string')) {
        throw new Error('La cota contiene puntos, desfase o texto no válidos.')
      }
    }
    const validPoint = (point: unknown) => !!point && typeof point === 'object' && isFiniteNumber((point as Record<string, unknown>).x) && isFiniteNumber((point as Record<string, unknown>).y)
    if (item.type === 'angularDimension' && (!validPoint(item.vertex) || !validPoint(item.start) || !validPoint(item.end) || !isFiniteNumber(item.radiusMm) || item.radiusMm <= 0 || (item.label !== undefined && typeof item.label !== 'string'))) {
      throw new Error('La cota angular contiene puntos, radio o texto no válidos.')
    }
    if (item.type === 'dimensionChain' && (!Array.isArray(item.points) || item.points.length < 2 || !item.points.every(validPoint) || !isFiniteNumber(item.offsetMm))) {
      throw new Error('La cadena de cotas contiene puntos o desfase no válidos.')
    }
    if (item.type === 'rackSystem' && (!Array.isArray(item.parts) || item.parts.length === 0 || !item.parts.every((part: unknown) => { if (!part || typeof part !== 'object') return false; const p = part as Record<string, unknown>; return typeof p.id === 'string' && typeof p.name === 'string' && (p.semanticKey === undefined || typeof p.semanticKey === 'string') && ['upright','beam','diagonal','horizontal','basePlate','anchor','protector','pallet','connector','connectorHook','lockingPin','cantileverArm','cantileverColumn'].includes(String(p.kind)) && ['x','y','z','width','depth','height'].every(k => isFiniteNumber(p[k])) && (p.width as number) > 0 && (p.depth as number) > 0 && (p.height as number) > 0 }) || !validBounds(item.bounds) || !isFiniteNumber(item.bayCount) || !Number.isInteger(item.bayCount) || item.bayCount < 0 || !isFiniteNumber(item.bayWidthMm) || item.bayWidthMm < 0 || !isFiniteNumber(item.depthMm) || item.depthMm <= 0 || !isFiniteNumber(item.heightMm) || item.heightMm <= 0 || !isFiniteNumber(item.levels) || !Number.isInteger(item.levels) || item.levels < 1 || !isFiniteNumber(item.palletsPerLevel) || !Number.isInteger(item.palletsPerLevel) || item.palletsPerLevel < 0 || !isFiniteNumber(item.palletWidthMm) || item.palletWidthMm < 0 || !isFiniteNumber(item.palletDepthMm) || item.palletDepthMm < 0 || !isFiniteNumber(item.uprightWidthMm) || item.uprightWidthMm <= 0 || !isFiniteNumber(item.bracePanels) || item.bracePanels < 0 || typeof item.includeAnchors !== 'boolean' || typeof item.includeProtectors !== 'boolean')) { throw new Error('El sistema de estantería contiene dimensiones o parámetros no válidos.') }
    if (item.type === 'rackSystem') {
      if (item.partOverrides !== undefined && (!Array.isArray(item.partOverrides) || !item.partOverrides.every((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return false
        const override = entry as Record<string, unknown>
        return typeof override.semanticKey === 'string' && Boolean(override.semanticKey) && Boolean(override.patch) && typeof override.patch === 'object' && !Array.isArray(override.patch)
      }))) throw new Error('El sistema contiene personalizaciones paramétricas no válidas.')
      if (item.appOrigin !== undefined && (!item.appOrigin || typeof item.appOrigin !== 'object' || Array.isArray(item.appOrigin))) { throw new Error('El sistema contiene datos de procedencia no válidos.') }
      if (item.beamLevelHeightsMm !== undefined && (!Array.isArray(item.beamLevelHeightsMm) || !(item.beamLevelHeightsMm as unknown[]).every((v: unknown) => isFiniteNumber(v) && (v as number) > 0))) { throw new Error('El sistema contiene cotas de larguero no válidas.') }
      if (item.rotationDeg !== undefined && (!isFiniteNumber(item.rotationDeg) || ![0, 90, 180, 270].includes(((item.rotationDeg as number) % 360 + 360) % 360))) { throw new Error('El sistema contiene una rotación no válida.') }
      if (item.suppressedPartKeys !== undefined && (!Array.isArray(item.suppressedPartKeys) || !item.suppressedPartKeys.every((key: unknown) => typeof key === 'string' && key.length > 0))) {
        throw new Error('El sistema contiene identificadores de piezas suprimidas no válidos.')
      }
      // Fase 3: estado vivo del gemelo (opcional; proyectos antiguos no lo traen).
      if (item.damageObservations !== undefined && (!Array.isArray(item.damageObservations) || !item.damageObservations.every((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return false
        const o = entry as Record<string, unknown>
        return typeof o.id === 'string' && o.id.length > 0
          && typeof o.partId === 'string' && o.partId.length > 0
          && (o.partSemanticKey === undefined || typeof o.partSemanticKey === 'string')
          && typeof o.partKind === 'string' && o.partKind.length > 0
          && typeof o.damageCode === 'string' && o.damageCode.length > 0
          && isFiniteNumber(o.measurementMm) && (o.measurementMm as number) >= 0
          && typeof o.description === 'string'
          && typeof o.inspectorName === 'string'
          && typeof o.detectedDate === 'string' && o.detectedDate.length > 0
          && ['abierto', 'en-reparacion', 'reparado'].includes(String(o.status))
      }))) throw new Error('El sistema contiene observaciones de daño no válidas.')
      if (item.inspections !== undefined && (!Array.isArray(item.inspections) || !item.inspections.every((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return false
        const r = entry as Record<string, unknown>
        return typeof r.id === 'string' && r.id.length > 0
          && typeof r.systemId === 'string' && r.systemId.length > 0
          && ['visual', 'experto'].includes(String(r.inspectionType))
          && typeof r.inspectorName === 'string'
          && typeof r.inspectionDate === 'string' && r.inspectionDate.length > 0
          && typeof r.nextInspectionDate === 'string' && r.nextInspectionDate.length > 0
          && Array.isArray(r.findings) && (r.findings as unknown[]).every(f => typeof f === 'string')
          && ['completada', 'pendiente'].includes(String(r.status))
      }))) throw new Error('El sistema contiene registros de inspección no válidos.')
    }
    if (item.type === 'rackFrame' && (!validBounds(item.bounds) || !isFiniteNumber(item.levels) || item.levels < 1 || !isFiniteNumber(item.uprightWidthMm) || item.uprightWidthMm <= 0 || !isFiniteNumber(item.bracePanels) || item.bracePanels < 1)) {
      throw new Error('El bastidor contiene dimensiones o parámetros no válidos.')
    }
    if (item.type === 'rackBay' && (!validBounds(item.bounds) || !isFiniteNumber(item.levels) || item.levels < 1 || !isFiniteNumber(item.palletsPerLevel) || item.palletsPerLevel < 1 || !isFiniteNumber(item.palletWidthMm) || item.palletWidthMm <= 0 || !isFiniteNumber(item.palletDepthMm) || item.palletDepthMm <= 0)) {
      throw new Error('El vano convencional contiene dimensiones o parámetros no válidos.')
    }
    if (item.type === 'rackComponent' && (!validBounds(item.bounds) || !['beam', 'diagonal', 'horizontal', 'basePlate', 'anchor', 'protector'].includes(String(item.componentKind)) || !isFiniteNumber(item.thicknessMm) || item.thicknessMm <= 0)) {
      throw new Error('El componente de estantería contiene parámetros no válidos.')
    }
  }
  for (const layer of project.layers) {
    if (!layer || typeof layer.id !== 'string' || typeof layer.name !== 'string' || typeof layer.visible !== 'boolean' || typeof layer.locked !== 'boolean') {
      throw new Error('El proyecto contiene una capa no válida.')
    }
  }
  if (!project.layers.some(layer => layer.id === 'annotations')) {
    project.layers.push({ id: 'annotations', name: 'Cotas', visible: true, locked: false })
  }
  // Rebuild generated rack members on import so legacy projects gain the current bracing,
  // section previews and connector assemblies while retaining explicit overrides/suppressions.
  project.entities = project.entities.map(entity => {
    if (entity.type !== 'rackSystem') return entity
    const hasConnectors = entity.parts.some(part => part.kind === 'connector')
    const missingSection = entity.parts.some(part => ['upright', 'beam', 'diagonal', 'horizontal'].includes(part.kind) && !part.sectionProfile)
    return !hasConnectors || missingSection ? regenerateRackSystem(entity) : entity
  })
  return project as Project
}
