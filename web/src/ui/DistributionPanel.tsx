import { useState } from 'react'
import type { Entity } from '../domain/model'
import { distributeEntities, alignEntities, type DistributionRule, type DistributionAxis } from '../domain/distribution'

type Props = {
  entities: Entity[]
  selectedIds: string[]
  onEntitiesChange: (entities: Entity[]) => void
  setStatus: (status: string) => void
}

export default function DistributionPanel({ entities, selectedIds, onEntitiesChange, setStatus }: Props) {
  const [axis, setAxis] = useState<DistributionAxis>('horizontal')
  const [spacing, setSpacing] = useState(1000)
  const [align, setAlign] = useState<'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'>('center')

  const canDistribute = selectedIds.length >= 2
  const canAlign = selectedIds.length >= 2

  function handleDistribute() {
    if (!canDistribute) {
      setStatus('Selecciona al menos 2 elementos para distribuir.')
      return
    }
    const rule: DistributionRule = { axis, spacingMm: spacing, align }
    const result = distributeEntities(entities, selectedIds, rule)
    onEntitiesChange(result.entities)
    setStatus(`${result.movedCount} elemento(s) distribuido(s)`)
  }

  function handleAlign(alignTo: 'min' | 'max' | 'center') {
    if (!canAlign) {
      setStatus('Selecciona al menos 2 elementos para alinear.')
      return
    }
    const result = alignEntities(entities, selectedIds, axis, alignTo)
    onEntitiesChange(result.entities)
    setStatus(`${result.movedCount} elemento(s) alineado(s)`)
  }

  return (
    <section className="distribution-panel">
      <h3>Distribución y alineación</h3>
      <p className="hint">{selectedIds.length} elemento(s) seleccionado(s)</p>
      <label className="field-label">
        Eje
        <select className="text-input" value={axis} onChange={e => setAxis(e.target.value as DistributionAxis)}>
          <option value="horizontal">Horizontal (X)</option>
          <option value="vertical">Vertical (Y)</option>
        </select>
      </label>
      <label className="field-label">
        Espaciado (mm)
        <input
          type="number"
          className="text-input"
          value={spacing}
          onChange={e => setSpacing(Number(e.target.value))}
          min={0}
          step={100}
        />
      </label>
      <label className="field-label">
        Alineación
        <select className="text-input" value={align} onChange={e => setAlign(e.target.value as typeof align)}>
          <option value="left">Izquierda</option>
          <option value="center">Centro</option>
          <option value="right">Derecha</option>
          <option value="top">Arriba</option>
          <option value="middle">Medio</option>
          <option value="bottom">Abajo</option>
        </select>
      </label>
      <div className="distribution-actions">
        <button className="btn muted" onClick={handleDistribute} disabled={!canDistribute}>
          Distribuir
        </button>
        <button className="btn muted" onClick={() => handleAlign('min')} disabled={!canAlign}>
          Alinear mín
        </button>
        <button className="btn muted" onClick={() => handleAlign('center')} disabled={!canAlign}>
          Alinear centro
        </button>
        <button className="btn muted" onClick={() => handleAlign('max')} disabled={!canAlign}>
          Alinear máx
        </button>
      </div>
    </section>
  )
}
