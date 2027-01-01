import { useMemo, useState } from 'react'
import { importRackLookupWorkbook, type LookupImportResult } from '../domain/excelLookupImport'
import { lookupRowToManufacturerComponent } from '../domain/lookupComponentAdapter'
import { validateManufacturerComponent, type ManufacturerComponent } from '../domain/manufacturerCatalog'

const STORAGE_KEY = 'rack-engineering-studio.manufacturer-catalog.v1'

function readStoredCatalog(): ManufacturerComponent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(validateManufacturerComponent)
  } catch {
    return []
  }
}

export default function CatalogImportPanel() {
  const [result, setResult] = useState<LookupImportResult | null>(null)
  const [catalog, setCatalog] = useState<ManufacturerComponent[]>(readStoredCatalog)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(file?: File) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const imported = await importRackLookupWorkbook(await file.arrayBuffer(), file.name)
      const components = imported.rows.map((row, index) => lookupRowToManufacturerComponent(row, index))
      const merged = new Map(catalog.map(component => [component.id, component]))
      components.forEach(component => merged.set(component.id, component))
      const nextCatalog = [...merged.values()]
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCatalog))
      setCatalog(nextCatalog)
      setResult(imported)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer o guardar el libro Excel.')
      setResult(null)
    } finally {
      setBusy(false)
    }
  }

  const visibleComponents = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase()
    if (!query) return catalog
    return catalog.filter(component =>
      [component.manufacturer, component.family, component.partCode, component.description]
        .some(value => value.toLocaleLowerCase().includes(query)),
    )
  }, [catalog, filter])

  function exportCatalog() {
    const blob = new Blob([JSON.stringify({ schemaVersion: 1, components: catalog }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'rack-engineering-manufacturer-catalog.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return <section className="selection-tools catalog-panel" aria-label="Biblioteca paramétrica">
    <div><b>Biblioteca paramétrica</b><span>{catalog.length} componentes guardados en este navegador</span></div>
    <label className="btn muted catalog-import-button">
      {busy ? 'Leyendo Excel…' : 'Importar catálogo Excel'}
      <input type="file" accept=".xlsx,.xls" hidden disabled={busy} onChange={event => { void load(event.target.files?.[0]); event.currentTarget.value = '' }}/>
    </label>
    {catalog.length > 0 && <div className="catalog-actions">
      <button type="button" className="tool" onClick={exportCatalog}>Exportar biblioteca JSON</button>
    </div>}
    {error && <p role="alert" className="meta">{error}</p>}
    {result && <div className="meta" aria-live="polite">
      <p><b>{result.rows.length}</b> registros importados; {result.rows.filter(row => row.manufacturer).length} con fabricante indicado.</p>
      {Object.entries(result.sheets).map(([name, count]) => <p key={name}>{name.replace('Lookup_', '')}: {count}</p>)}
      <p>Los registros quedan como extraídos, no verificados. Las cargas y otros valores de origen se conservan, pero no alimentan cálculos.</p>
      {result.warnings.map(warning => <p key={warning}>Aviso: {warning}</p>)}
    </div>}
    {catalog.length > 0 && <>
      <input className="text-input catalog-filter" aria-label="Buscar componente" placeholder="Buscar referencia o fabricante…" value={filter} onChange={event => setFilter(event.target.value)}/>
      <div className="catalog-component-list">
        {visibleComponents.map(component => <details className="catalog-component" key={component.id}>
          <summary><b>{component.partCode}</b><small>{component.manufacturer}</small></summary>
          <div className="catalog-component-meta">
            <span>Familia: {component.family}</span>
            <span>Estado: {component.validationStatus} · sección no clasificada</span>
            <span>Fuente: {component.sourceDocument}</span>
            {Object.entries(component.dimensionsMm).map(([key, value]) => <span key={key}>{key}: {value} mm</span>)}
            {Object.entries(component.sectionProperties).map(([key, value]) => <span key={key}>{key}: {value}</span>)}
            <details><summary>Valores originales ({Object.keys(component.sourceValues ?? {}).length})</summary>
              <dl>{Object.entries(component.sourceValues ?? {}).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value ?? '—')}</dd></div>)}</dl>
            </details>
            <p>{component.notes}</p>
          </div>
        </details>)}
        {visibleComponents.length === 0 && <p className="empty">No hay coincidencias.</p>}
      </div>
    </>}
    <p className="hint">La biblioteca se guarda localmente en este navegador. Exporta el JSON para conservar o trasladar los registros. No se suben a ningún servidor.</p>
  </section>
}
