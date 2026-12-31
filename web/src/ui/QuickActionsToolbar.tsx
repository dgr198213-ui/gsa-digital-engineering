import type { RackSystem } from '../domain/model'

type Props = {
  selectedEntity: RackSystem | null
  onAddRack: () => void
  onExportDxf: () => void
  onExportProject: () => void
  onDownloadReport: () => void
  onToggle3D: () => void
  show3D: boolean
}

export default function QuickActionsToolbar({
  selectedEntity,
  onAddRack,
  onExportDxf,
  onExportProject,
  onDownloadReport,
  onToggle3D,
  show3D,
}: Props) {
  return (
    <div className="quick-actions-toolbar">
      <button className="quick-action" onClick={onAddRack} title="Añadir sistema de estantería">
        <span className="quick-action-icon">＋</span>
        <span className="quick-action-label">Añadir</span>
      </button>
      <button className="quick-action" onClick={onToggle3D} title={show3D ? 'Volver a 2D' : 'Ver en 3D'}>
        <span className="quick-action-icon">{show3D ? '2D' : '3D'}</span>
        <span className="quick-action-label">{show3D ? '2D' : '3D'}</span>
      </button>
      <div className="quick-action-divider" />
      <button className="quick-action" onClick={onExportDxf} title="Exportar DXF">
        <span className="quick-action-icon">DXF</span>
        <span className="quick-action-label">DXF</span>
      </button>
      <button className="quick-action" onClick={onExportProject} title="Exportar proyecto JSON">
        <span className="quick-action-icon">JSON</span>
        <span className="quick-action-label">JSON</span>
      </button>
      {selectedEntity && (
        <button className="quick-action" onClick={onDownloadReport} title="Descargar informe técnico">
          <span className="quick-action-icon">📄</span>
          <span className="quick-action-label">Informe</span>
        </button>
      )}
    </div>
  )
}
