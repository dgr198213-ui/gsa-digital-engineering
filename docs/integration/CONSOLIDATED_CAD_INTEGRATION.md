# Consolidación de GSA Digital Engineering

**Estado:** propuesta de integración preparada; no se han copiado módulos de código ni se ha alterado ningún repositorio fuente.  
**Destino único:** `dgr198213-ui/gsa-digital-engineering`  
**Rama de trabajo:** `integration/consolidated-cad-platform`

## 1. Objetivo

Consolidar en GSA Digital Engineering las capacidades reutilizables de los repositorios CAD y de ingeniería existentes, manteniendo cada repositorio original intacto como fuente histórica y de desarrollo. La consolidación será una integración selectiva por módulos y contratos, no una copia indiscriminada de aplicaciones ni una sustitución inmediata de la demo publicada.

## 2. Fuentes inspeccionadas

Inventario tomado de los árboles Git de `main` en la fecha de esta revisión. Los SHA identifican exactamente el commit inspeccionado:

| Repositorio fuente | Commit inspeccionado | Capacidades detectadas |
|---|---|---|
| `rack-engineering-studio` | `5e6ac51c14eb44f243f83f6567c53e81c2d64337` | Editor CAD 2D; modelos paramétricos; geometría y ensamblajes 3D; perfiles; DXF/STL; despiece; importación Excel; catálogo de fabricante; pruebas de dominio y geometría; prototipo OCCT/WASM. |
| `rackpilot` | `c53f0dbcadbe4d9d798b2cd6bad4a46cbc64e4d1` | Modelo APR; implantación y layouts; unidades de carga; catálogo; documentación técnica y gobierno de fuentes; páginas de trabajo y geometría APR. |
| `rackdraft` | `a358896a1805458d68aa778e6f3df46f277a7acf` | Dibujo SVG; planta/alzado/perfil; sistemas y parámetros; reglas; BOM; DXF; informes técnicos; registro de datos y fuentes. |
| `rack-layout-studio` | `6c9fafbc15277f83e99ee6c6d344de5d97582db6` | Backend FastAPI; validación geométrica; catálogo y policy gate; trazabilidad; DXF por capas; BOM; controles de liberación y pruebas. |
| `almacena` | `9eb401a8376687511df47cc6df376ba2c393aa91` | Layout de almacén; motor determinista de posiciones; escenarios; importación y calibración de fondo PDF; almacenamiento local. |
| `gsa-digital-engineering` | `cf648d5557df9732b820accfe4ec6227a169f94c` | Base destino FastAPI/PostgreSQL; demo CAD web existente en `demo/cad`; documentación de arquitectura y operaciones. |

Los SHA anteriores son referencias de auditoría, no una afirmación de que los repositorios fuente estén congelados. Antes de portar cada módulo se debe volver a comparar el HEAD de origen.

## 3. Arquitectura de destino propuesta

Mantener el monolito modular de GSA Digital Engineering como aplicación y backend principales. Evitar desplegar cinco aplicaciones duplicadas dentro del producto.

```text
gsa-digital-engineering/
├── src/gsa/
│   ├── api/                 # API y contratos HTTP
│   ├── core/                # configuración, identidad, permisos y auditoría
│   ├── projects/            # proyectos, revisiones y documentos
│   ├── catalog/             # fabricantes, familias, modelos y procedencia
│   ├── apr/                 # APR, unidades de carga y configuración
│   ├── layout/               # implantación y distribución de almacenes
│   ├── cad/                  # entidades 2D, cotas, capas, snapping y DXF
│   ├── geometry/             # componentes, perfiles, transformaciones y 3D
│   ├── engineering/          # reglas, evaluaciones y evidencias técnicas
│   ├── reports/              # BOM, planos e informes
│   └── inspections/          # inspecciones y observaciones (evolución)
├── frontend/                 # interfaz principal modular
├── packages/                 # contratos y bibliotecas compartidas
├── demo/cad/                 # demo actual, conservada hasta sustitución verificada
├── docs/integration/         # matriz de procedencia, decisiones y pruebas
└── tests/                    # pruebas unitarias, integración y regresión
```

La estructura es una dirección de diseño, no carpetas ya creadas ni módulos implementados.

## 4. Asignación de capacidades

| Capacidad de destino | Fuente prioritaria | Tratamiento |
|---|---|---|
| Motor geométrico CAD 2D y snapping | rack-engineering-studio | Portar dominio y pruebas; adaptar UI al shell de destino. |
| Modelo paramétrico y tipologías | rack-engineering-studio + rackdraft | Definir un único modelo canónico y adaptadores; resolver divergencias antes de migrar. |
| Ensamblajes 3D y perfiles | rack-engineering-studio | Portar por etapas; conservar estado ilustrativo y no inferir propiedades resistentes. |
| APR, unidad de carga y proyecto | rackpilot | Extraer contratos de datos; versionar esquema y migraciones. |
| Catálogo y procedencia de fabricantes | rackpilot + rack-engineering-studio + rackdraft | Unificar identidad, fuente, revisión y estado de validación; no fusionar registros ambiguos automáticamente. |
| Layout de almacén y escenarios | almacena + rackpilot | Reutilizar solver y modelo de escenarios mediante contratos; evitar dos motores de distribución activos sin comparación. |
| BOM, informes y exportaciones | rackdraft + rack-layout-studio + rack-engineering-studio | Unificar DTOs y exportadores; pruebas golden de DXF/PDF/CSV. |
| Policy Gate y liberación | rack-layout-studio | Adoptar controles como política de dominio; no simular firma ni aprobación externa. |
| API, persistencia, permisos y auditoría | gsa-digital-engineering + controles de rack-layout-studio | Mantener backend destino como autoridad; migraciones explícitas y pruebas. |

## 5. Orden de integración

1. **Contratos y trazabilidad:** unidades, identificadores, estados de validación, procedencia de datos, revisiones y esquema de proyecto.
2. **CAD 2D:** entidades, capas, cotas, snapping, edición y exportación DXF. Añadir pruebas de regresión visual y geométrica.
3. **Modelo paramétrico:** componentes y ensamblajes; primero convencional, después cantiléver, compactación y dinámicas.
4. **APR y layout:** integrar unidad de carga, escenarios, restricciones y solver con geometría CAD.
5. **Catálogo:** importadores, normalización, deduplicación revisable y vínculo a documento/fabricante/modelo/edición/página.
6. **3D y despiece:** ensamblajes, perfiles, BOM y exportación; validar correspondencia 2D/3D/BOM.
7. **Documentación y policy gate:** informes, evidencias, bloqueos de liberación y auditoría.
8. **Sustitución de demo:** solo cuando la aplicación integrada supere los criterios de aceptación; mantener ruta y compatibilidad o publicar redirección controlada.

## 6. PRs pendientes en rack-engineering-studio

En la revisión de origen se detectaron PR abiertas #12, #13, #14, #15, #16 y #17. Incluyen snapping CAD, perfiles I ilustrativos, posiciones de profundidad Drive-In, Push-Back y Pallet Live, y configuración de cantiléver unilateral/bilateral.

No se deben fusionar automáticamente en el repositorio fuente ni asumir que están desplegadas. Cada PR requiere:
- comprobar el estado actual y el SHA de la rama;
- esperar CI verde (typecheck, tests y build);
- revisar diff y compatibilidad con el modelo canónico;
- portar o integrar el cambio una sola vez en el destino;
- añadir pruebas de regresión y documentar procedencia.

Las pendientes #13–#17 declaran expresamente límites de geometría genérica/ilustrativa y ausencia de verificación estructural. Esos límites deben preservarse.

## 7. Condiciones de seguridad y calidad

- No borrar, renombrar ni modificar los repositorios originales durante esta consolidación.
- No sobrescribir `demo/cad` hasta disponer de una alternativa integrada probada y un plan de reversión.
- No copiar secretos, archivos `.env`, credenciales, datos reales ni artefactos de despliegue.
- Auditar licencias y avisos de terceros antes de copiar o redistribuir código, fuentes, iconos o bibliotecas.
- No mezclar automáticamente datos de fabricantes con modelos geométricos genéricos.
- Los datos desconocidos permanecen pendientes; no se sustituyen por cero ni por valores supuestos.
- Separar claramente geometría ilustrativa, estimación preliminar y cálculo estructural validado.
- Ningún resultado de cálculo, capacidad, anclaje, reparación o liberación se considera aprobado por el mero hecho de ser generado por software o IA.
- Mantener pruebas unitarias de cada fuente, contratos de integración, tests de API, builds y pruebas de regresión de exportaciones.

## 8. Criterios de aceptación para la consolidación

- La aplicación destino compila y sus pruebas pasan en CI.
- Planta, alzado y perfil representan el mismo modelo y sus cotas concuerdan.
- Los componentes 2D, ensamblajes 3D y BOM mantienen identificadores y cantidades coherentes.
- Las tipologías implementadas tienen pruebas geométricas por familia.
- DXF se abre correctamente y conserva unidades, capas y escala.
- Importación/exportación de proyecto es versionada y no pierde parámetros.
- Catálogo conserva fuente, revisión y estado de validación.
- No hay regresiones en la demo existente mientras no sea sustituida.
- El despliegue de Pages se verifica por SHA y URL antes de declararlo terminado.

## 9. Estado de esta entrega

**Preparado:** inventario de fuentes, snapshots de commit, asignación funcional, arquitectura objetivo, secuencia de integración, riesgos y criterios de aceptación.

**No realizado todavía:** portado de código, unificación efectiva de modelos, migraciones de datos, sustitución de interfaz, merge a `main` o despliegue. Estos pasos requieren integración incremental y CI verificable; este documento no debe interpretarse como una versión consolidada ya operativa.
