# Modelo de datos — base conceptual

Este documento define límites y entidades iniciales; no debe interpretarse como migración SQL lista para producción.

## Identidad y organización
- Client / Organization
- Installation
- FacilityZone
- Asset (UUID permanente, código legible único dentro de instalación, padre opcional, tipo y ciclo de vida)
- InstallationSource (plano original, levantamiento, fotografías, declaración del cliente, etc.)

## Catálogo
- StorageFamily: taxonomía jerárquica extensible.
- Manufacturer
- ProductFamily
- ProductModel
- ProductVariant
- ProductModelRevision
- AttributeDefinition / AttributeValue

Los modelos de catálogo no son activos físicos. Los productos no identificados pueden existir como registros provisionales vinculados a una instalación; no se promocionan al catálogo global automáticamente. Cada atributo debe admitir unidad, procedencia, estado de verificación, autor y fecha.

## Sistemas y componentes
- SystemInstance
- Component (referencia a Asset)
- ComponentRelationship (contains, supports, connected_to, anchored_to, protects, replaces, etc.)
- SystemRevision

## Geometría
- CoordinateFrame
- Placement
- ParametricDefinition
- SpatialRepresentation
- GeometryRevision

Mantener separadas definición paramétrica, colocación y representación espacial derivada. Validar transformaciones, unidades, geometría y consistencia de instalación.

## Ingeniería e inspección
- Material, LoadCase, LoadAssignment, LoadCombination
- AnalysisRun, AnalysisInput, AnalysisResult, AnalysisApproval
- RuleSource, RuleDocument, RuleVersion, Criterion, Applicability, Validation, Approval
- Inspection, InspectionItem, Incident, Measurement, IncidentEvidence, IncidentStatusHistory
- Repair, RepairItem, RepairAction, RepairEvidence, RepairVerification

## Documentos y salidas
- Document / DocumentRevision
- Drawing / DrawingRevision
- ExportJob / ExportArtifact
- LoadSign / LoadSignRevision / SignTemplate

Una placa de carga publicada debe conservar un snapshot de la configuración, geometría, capacidades aprobadas, fuente y responsable exactos.

## IA y auditoría
- AIProvider, ProviderCredentialReference, AIModel, ModelCapability
- ModelAssignment, RoutingPolicy, AIRequest, UsageRecord, Budget, DataPolicy, EvaluationRecord
- Event, AuditLog

Las credenciales se almacenan cifradas fuera del navegador; nunca en texto claro en tablas, logs o repositorio.

## Integridad obligatoria
- FKs y restricciones que impidan mezclar activos de instalaciones distintas.
- Ciclos prohibidos en jerarquías de activos.
- Relaciones tipadas y validadas.
- Versiones técnicas explícitas; no sobrescritura silenciosa.
- Valores desconocidos como NULL, nunca como cero por defecto.
- Trazabilidad de fuente y verificación para datos críticos.
- Unidades explícitas en API y persistencia.
