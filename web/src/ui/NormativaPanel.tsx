import { useState } from 'react'
import type { RackSystem, Project } from '../domain/model'
import {
  getDefaultSpecification,
  validateSpecification,
  generateSpecificationReport,
} from '../engineering/specificationUNE15629'
import {
  getRequiredValidations,
  isValidForUse,
  type ValidationRecord,
  type LifecycleState,
} from '../engineering/validationUNE58014'
import { analyzeStructuralModelEN15512 } from '../engineering/structuralAnalysisEN15512'
import { buildStructuralModelFromRack } from '../engineering/structuralModel'
import {
  assessDamageEN15635,
  generateRatingPlateEN15635,
  generateRatingPlateContentEN15635,
  DAMAGE_CODES,
  type DamageCode,
} from '../engineering/damageAssessmentEN15635'
import { downloadTechnicalReport } from '../engineering/technicalReport'

type Props = {
  system: RackSystem
  project: Project
  setStatus: (status: string) => void
}

type Tab = 'especificacion' | 'validacion' | 'analisis' | 'danos' | 'placa' | 'informe'

export default function NormativaPanel({ system, project, setStatus }: Props) {
  const projectId = project.id
  const [tab, setTab] = useState<Tab>('especificacion')
  const [lifecycleState, setLifecycleState] = useState<LifecycleState>('original')
  const [analysisResult, setAnalysisResult] = useState<any>(null)
  const [damageMeasurement, setDamageMeasurement] = useState(5)
  const [selectedPartForDamage, setSelectedPartForDamage] = useState(system.parts[0]?.id ?? '')
  const [damageCode, setDamageCode] = useState<DamageCode>('DF')
  
  const spec = getDefaultSpecification(system)
  const specValidation = validateSpecification(spec)
  const requiredValidations = getRequiredValidations(lifecycleState)
  const ratingPlate = generateRatingPlateEN15635(system)
  
  const selectedPart = system.parts.find(p => p.id === selectedPartForDamage) ?? system.parts[0]
  const beamLength = selectedPart?.kind === 'beam' ? selectedPart.width : undefined
  const damageAssessment = selectedPart ? assessDamageEN15635(selectedPart, damageMeasurement, damageCode, beamLength) : null
  
  // Mock validation records for demonstration
  const mockRecords: ValidationRecord[] = []
  const validityCheck = isValidForUse(mockRecords, [], new Date().toISOString())
  
  function handleRunAnalysis() {
    setStatus('Ejecutando análisis EN 15512...')
    const context = { projectId, projectRevision: 'current', units: 'mm' as const }
    const { model } = buildStructuralModelFromRack(system, context)
    const { result } = analyzeStructuralModelEN15512(model)
    setAnalysisResult(result)
    setStatus(`Análisis EN 15512 completado: ${result.checks.length} verificaciones`)
  }

  function downloadContent(content: string, filename: string) {
    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
    setStatus('Archivo descargado')
  }

  const levelColors: Record<string, string> = {
    verde: '#22c55e',
    ambar: '#f59e0b',
    rojo: '#ef4444',
  }

  return (
    <section className="normativa-panel">
      <h3>Herramientas técnicas · módulo experimental</h3>
      <div role="alert" className="validation-status invalid">
        <strong>NO VALIDADO PARA USO PROFESIONAL.</strong> Este módulo contiene valores de ejemplo,
        hipótesis genéricas y validaciones incompletas. No constituye cálculo estructural,
        certificado, placa de cargas aprobada ni evaluación normativa. No utilizar sus resultados
        para diseñar, montar, inspeccionar o autorizar instalaciones. Requiere datos de fabricante,
        normativa controlada, hipótesis justificadas y revisión por técnico competente.
      </div>
      <div className="normativa-tabs">
        <button className={tab === 'especificacion' ? 'active' : ''} onClick={() => setTab('especificacion')}>
          Especificación
        </button>
        <button className={tab === 'validacion' ? 'active' : ''} onClick={() => setTab('validacion')}>
          Validación
        </button>
        <button className={tab === 'analisis' ? 'active' : ''} onClick={() => setTab('analisis')}>
          Análisis EN 15512
        </button>
        <button className={tab === 'danos' ? 'active' : ''} onClick={() => setTab('danos')}>
          Daños EN 15635
        </button>
        <button className={tab === 'placa' ? 'active' : ''} onClick={() => setTab('placa')}>
          Placa
        </button>
        <button className={tab === 'informe' ? 'active' : ''} onClick={() => setTab('informe')}>
          Informe Técnico
        </button>
      </div>

      {tab === 'especificacion' && (
        <div className="tab-content">
          <h4>UNE-EN 15629:2009</h4>
          <div className="spec-summary">
            <p><b>Suelo:</b> {spec.floor.type} ({spec.floor.compressiveStrengthMPa} MPa)</p>
            <p><b>Anclaje:</b> {spec.anchoring.anchorType} Ø{spec.anchoring.anchorDiameterMm}mm</p>
            <p><b>Unidades de carga:</b> {spec.loadUnits.length} palets de {spec.loadUnits[0]?.weightKg}kg</p>
            <p><b>Vida útil:</b> {spec.designLifeYears} años</p>
          </div>
          <div className={`validation-status ${specValidation.valid ? 'valid' : 'invalid'}`}>
            {specValidation.valid ? '✓ Especificación válida' : `✗ ${specValidation.issues.length} problema(s)`}
          </div>
          {specValidation.issues.length > 0 && (
            <ul className="issues-list">
              {specValidation.issues.map((issue, i) => <li key={i}>{issue}</li>)}
            </ul>
          )}
          <button className="btn muted" onClick={() => downloadContent(generateSpecificationReport(spec, system), `${system.name}-especificacion.txt`)}>
            Descargar especificación
          </button>
        </div>
      )}

      {tab === 'validacion' && (
        <div className="tab-content">
          <h4>UNE 58014:2025</h4>
          <label className="field-label">
            Estado del ciclo de vida
            <select value={lifecycleState} onChange={e => setLifecycleState(e.target.value as LifecycleState)}>
              <option value="original">Estado original</option>
              <option value="cambio-unidad-carga">Cambio de unidad de carga</option>
              <option value="cambio-entorno">Cambio del entorno</option>
              <option value="cambio-configuracion-niveles">Cambio de configuración</option>
              <option value="cambio-ampliacion">Ampliación/reducción</option>
              <option value="cambio-ubicacion">Cambio de ubicación</option>
              <option value="reemplazo-componentes-no-identicos">Reemplazo no idénticos</option>
              <option value="reemplazo-componentes-identicos">Reemplazo idénticos</option>
              <option value="reparacion-componentes">Reparación</option>
              <option value="adicion-eliminacion-componentes">Adición/eliminación</option>
              <option value="combinacion">Combinación</option>
            </select>
          </label>
          <div className="required-validations">
            <b>Validaciones requerida:</b>
            <ul>{requiredValidations.map(v => <li key={v}>{v}</li>)}</ul>
          </div>
          <div className={`validation-status ${validityCheck.valid ? 'valid' : 'invalid'}`}>
            {validityCheck.valid ? '✓ Válido para uso' : `✗ Faltan: ${validityCheck.missingValidations.join(', ')}`}
          </div>
          <p className="hint">
            La emisión de certificados está deshabilitada: no existen registros reales de validación
            ni una identidad de técnico validador verificada.
          </p>
        </div>
      )}

      {tab === 'analisis' && (
        <div className="tab-content">
          <h4>UNE-EN 15512:2021+A1:2024</h4>
          <p className="hint">Análisis estructural con coeficientes de seguridad parciales.</p>
          <button className="btn" onClick={handleRunAnalysis}>▶ Ejecutar análisis EN 15512</button>
          {analysisResult && (
            <div className="analysis-results">
              <h5>Resultados ({analysisResult.checks.length} verificaciones)</h5>
              <div className="checks-list">
                {analysisResult.checks.slice(0, 10).map((check: any) => (
                  <div key={check.id} className={`check-item check-${check.status}`}>
                    <span>{check.status === 'pass' ? '✓' : check.status === 'fail' ? '✗' : '⚠'}</span>
                    <span>{check.title}</span>
                    <span>{check.result.toFixed(2)} {check.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'danos' && (
        <div className="tab-content">
          <h4>UNE-EN 15635:2010 — Evaluación de Daños</h4>
          <label className="field-label">
            Pieza a evaluar
            <select value={selectedPartForDamage} onChange={e => setSelectedPartForDamage(e.target.value)}>
              {system.parts.slice(0, 20).map(part => (
                <option key={part.id} value={part.id}>{part.name} ({part.kind})</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Tipo de daño
            <select value={damageCode} onChange={e => setDamageCode(e.target.value as DamageCode)}>
              {Object.entries(DAMAGE_CODES).map(([code, desc]) => (
                <option key={code} value={code}>{code}: {desc}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Deformación medida (mm)
            <input
              type="number"
              value={damageMeasurement}
              onChange={e => setDamageMeasurement(Number(e.target.value))}
              min={0}
              step={0.5}
            />
          </label>
          {damageAssessment && (
            <div className="damage-result" style={{ borderLeft: `4px solid ${levelColors[damageAssessment.level]}` }}>
              <h5 style={{ color: levelColors[damageAssessment.level] }}>
                Nivel {damageAssessment.level.toUpperCase()} — {damageAssessment.damageCode}
              </h5>
              <p><b>Acción requerida:</b> {damageAssessment.requiresAction}</p>
              {damageAssessment.actionDeadline && <p><b>Plazo:</b> {damageAssessment.actionDeadline}</p>}
              <p><b>Descripción:</b> {damageAssessment.description}</p>
              <p><b>Medición:</b> {damageAssessment.measurementMm} mm</p>
            </div>
          )}
          <div className="damage-legend">
            <h5>Leyenda de niveles (EN 15635 / Compendio)</h5>
            <p style={{ color: '#22c55e' }}>● VERDE: Solo vigilancia. Reevaluar en inspección anual.</p>
            <p style={{ color: '#f59e0b' }}>● ÁMBAR: Etiquetar, prohibir nuevas cargas. Plazo: 1 mes.</p>
            <p style={{ color: '#ef4444' }}>● ROJO: Descarga inmediata, aislamiento, sustitución. PROHIBIDA reparación.</p>
          </div>
        </div>
      )}

      {tab === 'placa' && (
        <div className="tab-content">
          <h4>UNE-EN 15635:2010 — Placa de Caractéristiques</h4>
          <div className="rating-plate-preview" style={{ border: '2px solid #333', padding: '16px', maxWidth: '350px' }}>
            <h4 style={{ textAlign: 'center', margin: '0 0 12px 0' }}>PLACA DE CHARACTERISTICAS</h4>
            <p><b>Sistema:</b> {ratingPlate.systemName}</p>
            <p><b>Carga máx/palet:</b> {ratingPlate.maxLoadPerPalletKg} kg</p>
            <p><b>Carga máx/nivel:</b> {ratingPlate.maxLoadPerLevelKg} kg</p>
            <p><b>Carga máx/módulo:</b> {ratingPlate.maxLoadPerBayKg} kg</p>
            <p><b>Niveles:</b> {ratingPlate.numberOfLevels}</p>
            <div style={{ fontSize: '10px', marginTop: '8px', borderTop: '1px solid #ccc', paddingTop: '8px' }}>
              <b>AVISOS:</b>
              {ratingPlate.safetyWarnings.slice(0, 3).map((w, i) => <p key={i} style={{ margin: '2px 0' }}>• {w}</p>)}
            </div>
            <p style={{ fontSize: '10px', marginTop: '8px' }}>UNE-EN 15635:2010 / NTP 852</p>
          </div>
          <button className="btn muted" onClick={() => downloadContent(generateRatingPlateContentEN15635(ratingPlate), `${system.name}-placa.txt`)}>
            Descargar placa
          </button>
        </div>
      )}
      {tab === 'informe' && (
        <div className="tab-content">
          <h4>Informe Técnico Integral</h4>
          <p className="hint">
            Genera un informe completo que integra todos los módulos normativa:
            especificación, análisis estructural, validación, daños y placa.
          </p>
          <div className="report-sections-preview">
            <h5>El informe incluye:</h5>
            <ul>
              <li>1. Información del proyecto</li>
              <li>2. Especificación UNE-EN 15629</li>
              <li>3. Análisis estructural EN 15512</li>
              <li>4. Validación UNE 58014</li>
              <li>5. Placa de características EN 15635</li>
              <li>6. Requisitos de seguridad NTP 852</li>
              <li>7. Límites biomecánicos ISO/TR 12295</li>
              <li>8. Referencias de fabricantes</li>
            </ul>
          </div>
          <button
            className="btn"
            onClick={() => {
              downloadTechnicalReport(system, project)
              setStatus('Informe técnico descargado')
            }}
          >
            📄 Descargar Informe Técnico
          </button>
          <p className="hint" style={{ marginTop: '8px', fontSize: '11px' }}>
            El informe incluye aviso legal: no constituye certificado ni aprobación normativa.
          </p>
        </div>
      )}
    </section>
  )
}
