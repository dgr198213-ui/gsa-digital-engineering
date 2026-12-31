# GSA Digital Engineering

Plataforma modular para ingeniería, gestión documental, gemelo digital e inspección de instalaciones de almacenamiento.

> Estado: scaffold técnico inicial. No es todavía un sistema listo para producción ni contiene cálculos estructurales certificados.

## Objetivos iniciales
- Gestionar instalaciones, zonas y activos físicos.
- Mantener catálogo técnico extensible de familias, fabricantes y modelos.
- Representar geometría 2D con revisiones.
- Importar y exportar DXF mediante adaptadores CAD.
- Registrar inspecciones, observaciones, mediciones, evidencias y reparaciones.
- Mantener trazabilidad, permisos y auditoría.
- Incorporar más adelante un AI Gateway con políticas de privacidad y presupuesto.

## Consolidación CAD

La integración de los repositorios CAD y de ingeniería se gestiona mediante una estrategia incremental y trazable. Consulta [el plan de consolidación](docs/integration/CONSOLIDATED_CAD_INTEGRATION.md) para ver el inventario de fuentes, la arquitectura objetivo, los criterios de aceptación y los límites de validación.

## Arquitectura
Monolito modular con API FastAPI, PostgreSQL/PostGIS, almacenamiento local y trabajadores para procesos CAD/documentales. Ver [arquitectura](docs/architecture.md), [modelo de datos](docs/data-model.md), [seguridad y operación](docs/security-operations.md) y [roadmap](docs/roadmap.md).

## Demo navegable 0.1

La interfaz de demostración está en [`demo/index.html`](demo/index.html). Puede abrirse directamente en un navegador o servirse localmente con `python -m http.server 8080` desde la raíz y visitando `http://localhost:8080/demo/`. Incluye únicamente datos ficticios; consulta [`demo/README.md`](demo/README.md) para conocer su alcance y limitaciones.

## Requisitos
- Python 3.12+
- Docker Desktop / Docker Engine con Docker Compose
- Git

## Inicio local
1. Copiar `.env.example` a `.env` y revisar valores.
2. Arrancar la base de datos: `docker compose up -d db`.
3. Crear entorno e instalar dependencias:
   ```bash
   python -m venv .venv
   # Windows PowerShell: .venv\\Scripts\\Activate.ps1
   # Linux/macOS: source .venv/bin/activate
   pip install -e ".[dev]"
   ```
4. Ejecutar API: `uvicorn gsa.api.main:app --reload`.
5. Comprobar `http://127.0.0.1:8000/health` y documentación en `/docs`.

## Alcance del scaffold
Incluye un endpoint de salud y una prueba automatizada. Los módulos de negocio, migraciones Alembic, autenticación, permisos y procesos CAD se implementarán por hitos. No cargar datos reales hasta asegurar la privacidad del repositorio y configurar los controles de acceso.

## Principios de ingeniería
- Milímetros como unidad geométrica canónica.
- UUID para identidad técnica y códigos legibles para operación.
- Producto de catálogo separado del componente físico instalado.
- Revisiones inmutables y procedencia de datos.
- Los valores desconocidos no se convierten en cero.
- La IA puede asistir, pero no aprobar cálculos, capacidades, reparaciones ni retorno al servicio.
- Toda capacidad estructural debe estar respaldada por fuente, configuración, método, revisión y aprobación competente.
