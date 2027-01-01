import { useState } from 'react'
import type { DamageObservation, InspectionRecordLite, RackSystem } from '../domain/model'
import { assessDamageEN15635, DAMAGE_CODES, type DamageCode } from '../engineering/damageAssessmentEN15635'
import { computeSystemTwinState } from '../geometry/twinState'

type Props = {
  system: RackSystem
  /** Pieza preseleccionada (la elegida en la vista 3D o en el despiece). */
  selectedPartId: string | null
  onChange: (system: RackSystem) => void
  setStatus: (status: string) => void
}

const today = () => new Date().toISOString().slice(0, 10)
const inOneYear = () => {
  const date = new Date()
  date.setFullYear(date.getFullYear() + 1)
  return date.toISOString().slice(0, 10)
}
const levelColor = (level: string) => level === 'rojo' ? '#ef4444' : level === 'ambar' ? '#f59e0b' : '#22c55e'

/**
 * Fase 3: registro de observaciones REALES de daño e inspecciones.
 * Todo lo que se guarda aquí persiste en el JSON del proyecto y alimenta
 * el color del gemelo 3D. Sin registros, el gemelo muestra «sin datos».
 */
export default function TwinStatePanel({ system, selectedPartId, onChange, setStatus }: Props) {
  const [partId, setPartId] = useState(selectedPartId ?? system.parts[0]?.id ?? '')
  const [damageCode, setDamageCode] = useState<DamageCode>('DF')
  const [measurement, setMeasurement] = useState(5)
  const [description, setDescription] = useState('')
  const [inspector, setInspector] = useState('')
  const [detectedDate, setDetectedDate] = useState(today())
  const [inspType, setInspType] = useState<'visual' | 'experto'>('visual')
  const [inspDate, setInspDate] = useState(today())
  const [nextDate, setNextDate] = useState(inOneYear())
  const [findings, setFindings] = useState('')

  const effectivePartId = system.parts.some(p => p.id === partId) ? partId : (selectedPartId ?? system.parts[0]?.id ?? '')
  const part = system.parts.find(p => p.id === effectivePartId)
  const preview = part ? assessDamageEN15635(part, measurement, damageCode, part.kind === 'beam' ? part.width : undefined) : null
  const twin = computeSystemTwinState(system).system
  const observations = system.damageObservations ?? []
  const inspections = system.inspections ?? []

  function addObservation() {
    if (!part) { setStatus('No hay pieza seleccionada para registrar el daño.'); return }
    if (!inspector.trim()) { setStatus('Indica el nombre del inspector: el registro debe ser trazable.'); return }
    if (!Number.isFinite(measurement) || measurement < 0) { setStatus('La medición debe ser un número ≥ 0 mm.'); return }
    const observation: DamageObservation = {
      id: crypto.randomUUID(),
      partId: part.id,
      partSemanticKey: part.semanticKey,
      partKind: part.kind,
      damageCode,
      measurementMm: measurement,
      description: description.trim() || `${DAMAGE_CODES[damageCode]} registrado en inspección`,
      inspectorName: inspector.trim(),
      detectedDate: detectedDate || today(),
      status: 'abierto',
    }
    onChange({ ...system, damageObservations: [...observations, observation] })
    setStatus(`Daño registrado en ${part.name}: nivel ${preview?.level.toUpperCase() ?? '—'} (EN 15635)`)
    setDescription('')
  }

  function updateObservation(id: string, patch: Partial<DamageObservation>) {
    onChange({
      ...system,
      damageObservations: observations.map(o => (o.id === id ? { ...o, ...patch } : o)),
    })
    setStatus('Observación actualizada')
  }

  function addInspection() {
    if (!inspector.trim()) { setStatus('Indica el nombre del inspector para la inspección.'); return }
    const record: InspectionRecordLite = {
      id: crypto.randomUUID(),
      systemId: system.id,
      inspectionType: inspType,
      inspectorName: inspector.trim(),
      inspectionDate: inspDate || today(),
      nextInspectionDate: nextDate || inOneYear(),
      findings: findings.split('\n').map(f => f.trim()).filter(Boolean),
      status: 'completada',
    }
    onChange({ ...system, inspections: [...inspections, record] })
    setStatus(`Inspección ${inspType} registrada (${record.inspectionDate})`)
    setFindings('')
  }

  return (
    <section className="twin-state-panel">
      <h4>Gemelo vivo · daño e inspección</h4>
      <p className="hint">
        Registra observaciones <b>reales</b> de campo: aparecerán coloreadas en la pestaña
        «Instalación». Sin registros, el gemelo muestra «sin datos» (no se asume estructura sana).
      </p>
      <div className="twin-summary">
        <span>Nivel del sistema: <b style={{ color: twin.worstLevel ? levelColor(twin.worstLevel) : '#64748b' }}>
          {twin.worstLevel ? twin.worstLevel.toUpperCase() : 'SIN DATOS'}</b></span>
        <span>Daño abierto: <b>{twin.openDamageCount}</b> · reparado: <b>{twin.repairedCount}</b></span>
        <span>Ocupación: <b>{twin.occupiedPositions}/{twin.palletPositions}</b>
          {twin.occupancyRatio !== null && <> ({Math.round(twin.occupancyRatio * 100)} %)</>}</span>
        {twin.nextInspectionDate && (
          <span className={twin.inspectionOverdue ? 'twin-overdue' : ''}>
            Próxima inspección: <b>{twin.nextInspectionDate}</b>{twin.inspectionOverdue ? ' · ¡VENCIDA!' : ''}
          </span>
        )}
      </div>

      <h5>Registrar daño (EN 15635)</h5>
      <label className="field-label">Pieza
        <select value={effectivePartId} onChange={e => setPartId(e.target.value)}>
          {system.parts.map(p => <option key={p.id} value={p.id}>{p.name} ({p.kind})</option>)}
        </select>
      </label>
      <div className="property-grid">
        <label>Código
          <select value={damageCode} onChange={e => setDamageCode(e.target.value as DamageCode)}>
            {Object.entries(DAMAGE_CODES).map(([code, desc]) => <option key={code} value={code}>{code}: {desc}</option>)}
          </select>
        </label>
        <label>Medición (mm)
          <input type="number" min="0" step="0.5" value={measurement} onChange={e => setMeasurement(Number(e.target.value))} />
        </label>
        <label>Inspector/a
          <input value={inspector} onChange={e => setInspector(e.target.value)} placeholder="Nombre (trazabilidad)" />
        </label>
        <label>Fecha de detección
          <input type="date" value={detectedDate} onChange={e => setDetectedDate(e.target.value)} />
        </label>
      </div>
      <label className="field-label">Descripción / hallazgo
        <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Qué se ha observado…" />
      </label>
      {preview && (
        <p className="hint" style={{ borderLeft: `4px solid ${levelColor(preview.level)}`, paddingLeft: 8 }}>
          Nivel resultante: <b>{preview.level.toUpperCase()}</b> · {preview.requiresAction}
          {preview.actionDeadline ? ` · plazo ${preview.actionDeadline}` : ''}
        </p>
      )}
      <button type="button" className="btn" onClick={addObservation}>Registrar observación</button>

      {observations.length > 0 && (
        <div className="twin-records">
          <h5>Observaciones ({observations.length})</h5>
          {[...observations].sort((a, b) => b.detectedDate.localeCompare(a.detectedDate) || b.id.localeCompare(a.id)).map(obs => {
            const obsPart = system.parts.find(p => p.id === obs.partId)
              ?? system.parts.find(p => p.semanticKey && p.semanticKey === obs.partSemanticKey)
            const level = obsPart && obs.status !== 'reparado'
              ? assessDamageEN15635(obsPart, obs.measurementMm, (obs.damageCode as DamageCode) in DAMAGE_CODES ? obs.damageCode as DamageCode : 'DF', obsPart.kind === 'beam' ? obsPart.width : undefined).level
              : null
            return (
              <div key={obs.id} className="twin-record" style={{ borderLeft: `4px solid ${level ? levelColor(level) : '#94a3b8'}` }}>
                <b>{obs.partKind}</b> · {obs.damageCode} · {obs.measurementMm} mm · {obs.status}
                <small>{obs.description} — {obs.inspectorName}, {obs.detectedDate}{obs.status === 'reparado' ? ` · reparado ${obs.repairedDate ?? 's/f'}` : ''}</small>
                <div className="twin-record-actions">
                  {obs.status === 'abierto' && <button type="button" className="btn muted" onClick={() => updateObservation(obs.id, { status: 'en-reparacion' })}>En reparación</button>}
                  {obs.status !== 'reparado' && (
                    <button
                      type="button" className="btn muted"
                      onClick={() => updateObservation(obs.id, { status: 'reparado', repairedDate: today(), repairDescription: 'Reparación registrada desde el gemelo vivo' })}
                    >Marcar reparado</button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <h5>Registrar inspección</h5>
      <div className="property-grid">
        <label>Tipo
          <select value={inspType} onChange={e => setInspType(e.target.value as 'visual' | 'experto')}>
            <option value="visual">Visual</option>
            <option value="experto">Experto (UNE 58014)</option>
          </select>
        </label>
        <label>Fecha
          <input type="date" value={inspDate} onChange={e => setInspDate(e.target.value)} />
        </label>
        <label>Próxima
          <input type="date" value={nextDate} onChange={e => setNextDate(e.target.value)} />
        </label>
        <label>Hallazgos (uno por línea)
          <input value={findings} onChange={e => setFindings(e.target.value)} placeholder="Sin hallazgos…" />
        </label>
      </div>
      <button type="button" className="btn muted" onClick={addInspection}>Registrar inspección</button>
      {inspections.length > 0 && (
        <div className="twin-records">
          <h5>Inspecciones ({inspections.length})</h5>
          {[...inspections].sort((a, b) => b.inspectionDate.localeCompare(a.inspectionDate) || b.id.localeCompare(a.id)).map(record => (
            <div key={record.id} className="twin-record">
              <b>{record.inspectionType}</b> · {record.inspectionDate} → próxima {record.nextInspectionDate}
              <small>{record.inspectorName}{record.findings.length ? ` · ${record.findings.join('; ')}` : ' · sin hallazgos'}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
