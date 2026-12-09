# Demo navegable GSA Digital Engineering 0.1

Esta demo es una interfaz autónoma de validación funcional con datos ficticios. No forma parte todavía de la aplicación productiva.

## Cómo abrirla
- Abrir `index.html` directamente en un navegador moderno.
- También puede servirse desde la raíz del repositorio con cualquier servidor estático, por ejemplo: `python -m http.server 8080` y visitar `http://localhost:8080/demo/`.

## Funciones simuladas
- Panel general e indicadores ficticios.
- Alta de instalaciones y búsqueda.
- Inventario de activos y consulta de fichas.
- Registro de inspecciones.
- Seguimiento de incidencias y creación de reparaciones.
- Cambios de estado de incidencias.
- Panel ilustrativo CAD con simulación de operaciones.
- Panel de proveedores LLM sin conexión ni credenciales.
- Datos guardados en `sessionStorage` durante la sesión del navegador y restauración de los datos iniciales.

## Límites deliberados
- No hay backend, autenticación, autorización, PostgreSQL, auditoría de servidor ni sincronización multiusuario.
- No se ejecutan cálculos estructurales ni se emiten dictámenes de seguridad.
- No se leen ni convierten ficheros DXF/DWG/PDF.
- No se conectan proveedores LLM ni se transmiten datos.
- Los registros son ficticios; no introducir información de clientes, planos, fotografías, secretos ni claves API.

La demo sirve para validar navegación, lenguaje funcional y flujos de trabajo antes de implementar los módulos reales.
