import type { Project } from '../domain/model'

type Props = {
  project: Project
  selectedCount: number
  status: string
  scale: number
  view: string
  show3D: boolean
}

export default function StatusBar({ project, selectedCount, status, scale, view, show3D }: Props) {
  const entityCounts = project.entities.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] ?? 0) + 1
    return acc
  }, {})
  
  const rackCount = entityCounts['rackSystem'] ?? 0
  const totalParts = project.entities
    .filter(e => e.type === 'rackSystem')
    .reduce((sum, e) => sum + (e.type === 'rackSystem' ? e.parts.length : 0), 0)
  
  return (
    <div className="status-bar">
      <div className="status-bar-left">
        <span className="status-item">
          <b>{project.name}</b>
        </span>
        <span className="status-item">{project.entities.length} elementos</span>
        {rackCount > 0 && (
          <span className="status-item">{rackCount} sistemas · {totalParts} piezas</span>
        )}
        {selectedCount > 0 && (
          <span className="status-item selected">{selectedCount} seleccionado(s)</span>
        )}
      </div>
      <div className="status-bar-center">
        <span className="status-message">{status}</span>
      </div>
      <div className="status-bar-right">
        <span className="status-item">{show3D ? '3D' : view}</span>
        <span className="status-item">Zoom: {Math.round(scale * 1000) / 10}%</span>
        <span className="status-item">mm</span>
      </div>
    </div>
  )
}
