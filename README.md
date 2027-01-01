# GSA Digital Engineering

Plataforma modular para diseño geométrico CAD, ingeniería, gestión documental e inspección de instalaciones de almacenamiento.

> **Estado:** editor CAD web integrado y desplegable en GitHub Pages; API DXF inicial operativa como servicio independiente. La plataforma no es todavía un sistema de cálculo estructural validado ni un entorno multiusuario de producción.

## Aplicación CAD

La aplicación web integra selectivamente el editor de Rack Engineering Studio en `web/`, conservando el repositorio de origen.

## Consolidación CAD

La integración de los repositorios CAD y de ingeniería se gestiona mediante una estrategia incremental y trazable. Consulta [el plan de consolidación](docs/integration/CONSOLIDATED_CAD_INTEGRATION.md) para ver el inventario de fuentes, la arquitectura objetivo, los criterios de aceptación y los límites de validación.

## Arquitectura
Monolito modular con API FastAPI, PostgreSQL/PostGIS, almacenamiento local y trabajadores para procesos CAD/documentales. Ver [arquitectura](docs/architecture.md), [modelo de datos](docs/data-model.md), [seguridad y operación](docs/security-operations.md) y [roadmap](docs/roadmap.md).

- **Editor 2D:** lienzo CAD, cuadrícula, capas, selección, movimiento, snapping, cotas lineales y angulares, cadenas de cotas, medición y herramientas de distribución.
- **Vistas:** planta, alzado frontal y perfil lateral.
- **Tipologías paramétricas:** convencional, cantiléver, Drive-In, Push-Back, Pallet Live y entreplanta.
- **Piezas y ensamblajes:** generación de componentes, bastidores, largueros, diagonales, horizontales, placas base, anclajes y protectores; geometría 3D de visualización.
- **Documentación:** láminas A1–A4, cajetín, escalas y salida imprimible/PDF.
- **Persistencia local:** autoguardado del navegador e importación/exportación de proyectos JSON.
- **Intercambio CAD:** exportación DXF 2000 en milímetros y STL ASCII.
- **Catálogos:** importación de datos de componentes y fichas de fabricante con procedencia/estado.

**Abrir aplicación:** https://dgr198213-ui.github.io/gsa-digital-engineering/

La demo anterior se conserva en [`/demo/`](https://dgr198213-ui.github.io/gsa-digital-engineering/demo/). El código y la procedencia de la interfaz están documentados en [`web/UPSTREAM.md`](web/UPSTREAM.md).

## API CAD DXF

La API FastAPI ofrece:

- `POST /cad/dxf/export`: genera DXF R2000 con unidades en milímetros y capas.
- `POST /cad/dxf/inspect`: inspecciona DXF ASCII UTF-8 enviado en Base64, informando entidades, capas, unidades y extensión.

La API requiere desplegar el backend Python por separado. GitHub Pages aloja únicamente la aplicación estática; la interfaz aún no está conectada a un backend remoto ni ofrece autenticación o sincronización multiusuario.

Consulta [documentación de la API DXF](docs/integration/CAD_DXF_API.md).

## Consolidación y procedencia

La consolidación de repositorios se realiza por módulos y con trazabilidad. El plan general está en [`CONSOLIDATED_CAD_INTEGRATION.md`](docs/integration/CONSOLIDATED_CAD_INTEGRATION.md). Los repositorios de origen permanecen intactos.

## Inicio local

### Aplicación web
Requisitos: Node.js 20+ y npm.

```bash
cd web
npm install
npm run dev
```

Verificación:

```bash
npm run typecheck
npm run test
npm run build
```

### API Python
Requisitos: Python 3.12+.

```bash
python -m venv .venv
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
# Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
uvicorn gsa.api.main:app --reload
```

Comprobar `http://127.0.0.1:8000/health` y la documentación OpenAPI en `/docs`.

## Límites de ingeniería y validación

- Los perfiles y dimensiones genéricos del editor son ilustrativos, no datos de fabricante ni detalles constructivos validados.
- La geometría visual no acredita capacidad portante, estabilidad, cumplimiento normativo ni aptitud para montaje.
- El panel técnico heredado se incluye únicamente como módulo experimental para conservar la interfaz y sus pruebas. Sus valores, análisis y evaluaciones no están validados para uso profesional; la emisión de certificados ficticios está deshabilitada.
- La API DXF no realiza cálculo estructural ni convierte automáticamente unidades.
- Los valores desconocidos no deben interpretarse como cero.
- No introducir datos reales de clientes hasta implantar autenticación, autorización, almacenamiento seguro, auditoría y política de privacidad.
- Toda capacidad o verificación técnica requiere fuente, hipótesis, método, revisión y aprobación competente.

## Backend y arquitectura

Monolito modular con FastAPI, PostgreSQL/PostGIS, almacenamiento y trabajadores CAD/documentales. Ver [arquitectura](docs/architecture.md), [modelo de datos](docs/data-model.md), [seguridad y operación](docs/security-operations.md) y [roadmap](docs/roadmap.md).
