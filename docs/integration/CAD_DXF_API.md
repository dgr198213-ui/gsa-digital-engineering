# CAD 2D: API DXF inicial

Esta primera integración incorpora un adaptador DXF al backend de GSA Digital Engineering. Es una base de intercambio geométrico; no es todavía el editor CAD visual ni un motor de cálculo.

## Endpoints

### `POST /cad/dxf/export`

Genera un DXF R2000 con `$INSUNITS=4` (milímetros). El contrato acepta entidades explícitas:

- `line`: exactamente dos puntos 2D.
- `circle`: centro y radio positivo.
- `polyline`: al menos dos puntos y opción `closed`.

Cada entidad declara un identificador de aplicación y una capa. El DXF conserva las capas y la geometría, pero el formato no recibe todavía un identificador GSA persistente por entidad.

Ejemplo:

```json
{
  "name": "Almacén - plano base",
  "units": "mm",
  "entities": [
    {"id":"beam-01","layer":"RACK_BEAMS","kind":"line","points":[[0,0],[2700,0]]},
    {"id":"anchor-01","layer":"SYMBOLS","kind":"circle","center":[50,50],"radius":8}
  ]
}
```

La respuesta devuelve el nombre de fichero, el contenido codificado en Base64, el número de entidades y las unidades.

### `POST /cad/dxf/inspect`

Recibe el contenido DXF ASCII en Base64 y devuelve:

- versión DXF;
- código y descripción de unidades;
- número y tipos de entidades de espacio modelo;
- capas declaradas;
- extensión XY cuando puede calcularse;
- advertencias si las unidades no están declaradas o no son milímetros.

## Límites y controles

- Tamaño máximo decodificado: 10 MiB.
- La inspección inicial admite DXF ASCII UTF-8; no admite DXF binario ni DWG.
- No se convierten unidades automáticamente. Una unidad desconocida debe resolverse antes de combinar geometrías.
- Las coordenadas se expresan en milímetros en las solicitudes de exportación.
- No se implementan todavía bloques, referencias externas, estilos de impresión, cotas CAD completas, layouts, atributos, imágenes ni preservación integral de metadatos.
- La API no valida capacidad estructural, conformidad normativa ni seguridad de una instalación.
- No introducir datos reales de clientes hasta que estén implantados autenticación, autorización, límites operativos y auditoría de servidor.

## Siguiente integración

1. Contrato común de proyecto, revisión, sistema y pieza.
2. Adaptador de importación con mapeo explícito de entidades y capas.
3. Pruebas de ida y vuelta DXF y tolerancias geométricas.
4. Integración del editor 2D React de Rack Engineering Studio tras revisar dependencias, licencias y estrategia de compilación.
5. Sustitución de la demo solo después de validar la aplicación integrada.
