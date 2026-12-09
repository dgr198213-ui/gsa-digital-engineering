# Seguridad y operación

## Estado inicial
El repositorio está destinado a evolucionar hacia un despliegue interno de oficina con acceso LAN. El servidor físico, sistema operativo, dominio y política corporativa de identidades siguen pendientes.

## Controles mínimos antes de datos reales
- Cambiar el repositorio a privado y restringir colaboradores.
- Cuentas individuales; prohibir credenciales compartidas.
- Roles de mínimo privilegio y autorización en backend.
- PostgreSQL no expuesto a Internet ni a toda la LAN innecesariamente.
- Secretos fuera del repositorio; rotación y cifrado en reposo.
- HTTPS en el despliegue de oficina cuando exista infraestructura de certificados.
- Registro de acciones relevantes sin almacenar secretos.
- Copias de seguridad diarias y copia independiente; prueba de restauración.
- Política de conservación y borrado de documentos.
- Clasificación de datos antes de enviar contenido a proveedores LLM.

## AI Gateway
No transmitir automáticamente planos, datos de clientes, fotografías o informes a servicios externos. La selección de proveedor debe aplicar política de datos, capacidades, disponibilidad y presupuesto. Presupuesto inicial propuesto: cero euros; proveedores de pago deshabilitados hasta autorización expresa. No implementar recarga automática.

La IA puede extraer, resumir y proponer; no puede aprobar cálculos, capacidades de carga, reparaciones ni retorno al servicio.

## Aviso de desarrollo
Las credenciales de ejemplo de Compose son exclusivamente locales y deben cambiarse antes de cualquier despliegue compartido. No usar este scaffold directamente en producción.
