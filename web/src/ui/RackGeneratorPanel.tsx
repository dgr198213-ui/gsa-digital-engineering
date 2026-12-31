import { useState } from 'react'
import type { RackSystem } from '../domain/model'
import {
  createConventionalRack,
  createCantileverRack,
  createDriveInRack,
  createPushBackRack,
  createPalletLiveRack,
  createMezzanineRack,
} from '../domain/rackSystem'
import { listTypologies, getDefaultValues, validateTypologyValues, type TypologyId } from '../domain/parametricRegistry'

type Props = {
  onAddSystem: (system: RackSystem) => void
  isLayerLocked: (layerId: string) => boolean
  setStatus: (status: string) => void
}

const TYPOLOGY_LABELS: Record<TypologyId, string> = {
  conventional: 'Convencional',
  cantilever: 'Cantiléver',
  'drive-in': 'Drive-in',
  'push-back': 'Push-back',
  'pallet-live': 'Pallet live',
  mezzanine: 'Entreplanta',
}

const TYPOLOGY_ICONS: Record<TypologyId, string> = {
  conventional: '▤',
  cantilever: '⚓',
  'drive-in': '▶',
  'push-back': '↩',
  'pallet-live': '↻',
  mezzanine: '⇡',
}

const CREATORS = {
  conventional: createConventionalRack,
  cantilever: createCantileverRack,
  'drive-in': createDriveInRack,
  'push-back': createPushBackRack,
  'pallet-live': createPalletLiveRack,
  mezzanine: createMezzanineRack,
} as const

export default function RackGeneratorPanel({ onAddSystem, isLayerLocked, setStatus }: Props) {
  const [typology, setTypology] = useState<TypologyId>('conventional')
  const [values, setValues] = useState<Record<string, number | boolean | string>>(() => getDefaultValues('conventional'))
  const [showAdvanced, setShowAdvanced] = useState(false)
  const typologies = listTypologies()
  const currentDef = typologies.find(t => t.id === typology)
  
  // Get essential parameters (first 6) vs advanced
  const essentialParams = currentDef?.parameters.slice(0, 6) ?? []
  const advancedParams = currentDef?.parameters.slice(6) ?? []
  
  function handleTypologyChange(newTypology: TypologyId) {
    setTypology(newTypology)
    setValues(getDefaultValues(newTypology))
  }

  function handleValueChange(key: string, value: number | boolean | string) {
    setValues(current => ({ ...current, [key]: value }))
  }

  function handleAdd() {
    if (isLayerLocked('equipment')) {
      setStatus('No se puede añadir el sistema: la capa Equipamiento está bloqueada.')
      return
    }
    const issues = validateTypologyValues(typology, values)
    if (issues.length) {
      setStatus(issues.map(i => i.message).join(' '))
      return
    }
    const id = crypto.randomUUID()
    const input = { ...values, x: 0, y: 0 } as any
    const creator = CREATORS[typology]
    const system = creator(input, id)
    system.name = `${TYPOLOGY_LABELS[typology]} ${Date.now()}`
    onAddSystem(system)
    setStatus(`${TYPOLOGY_LABELS[typology]} añadido`)
  }

  return (
    <div className="rack-generator-compact">
      <div className="typology-selector">
        <label className="field-label">Tipología</label>
        <div className="typology-grid">
          {typologies.map(t => (
            <button
              key={t.id}
              type="button"
              className={`typology-option ${typology === t.id ? 'active' : ''}`}
              onClick={() => handleTypologyChange(t.id)}
              title={t.description}
            >
              <span className="typology-icon">{TYPOLOGY_ICONS[t.id]}</span>
              <span className="typology-name">{TYPOLOGY_LABELS[t.id]}</span>
            </button>
          ))}
        </div>
      </div>
      
      {currentDef && (
        <p className="hint typology-description">{currentDef.description}</p>
      )}
      
      <div className="property-grid compact">
        {essentialParams.map(param => (
          <label key={param.key} className="param-field">
            <span>{param.label}</span>
            {param.unit === 'boolean' ? (
              <input
                type="checkbox"
                checked={Boolean(values[param.key])}
                onChange={e => handleValueChange(param.key, e.target.checked)}
              />
            ) : (
              <input
                type="number"
                min={param.min}
                max={param.max}
                step={param.unit === 'count' ? 1 : 10}
                value={Number(values[param.key] ?? param.defaultValue ?? 0)}
                onChange={e => handleValueChange(param.key, Number(e.target.value))}
              />
            )}
          </label>
        ))}
      </div>
      
      {advancedParams.length > 0 && (
        <button
          type="button"
          className="btn-link"
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          {showAdvanced ? '− Menos opciones' : '+ Más opciones'}
        </button>
      )}
      
      {showAdvanced && advancedParams.length > 0 && (
        <div className="property-grid compact advanced">
          {advancedParams.map(param => (
            <label key={param.key} className="param-field">
              <span>{param.label}</span>
              {param.unit === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={Boolean(values[param.key])}
                  onChange={e => handleValueChange(param.key, e.target.checked)}
                />
              ) : (
                <input
                  type="number"
                  min={param.min}
                  max={param.max}
                  step={param.unit === 'count' ? 1 : 10}
                  value={Number(values[param.key] ?? param.defaultValue ?? 0)}
                  onChange={e => handleValueChange(param.key, Number(e.target.value))}
                />
              )}
            </label>
          ))}
        </div>
      )}
      
      <button className="btn primary full-width" onClick={handleAdd}>
        ＋ Añadir {TYPOLOGY_LABELS[typology]}
      </button>
    </div>
  )
}
