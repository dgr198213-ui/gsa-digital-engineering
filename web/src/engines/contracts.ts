export const ENGINE_CONTRACT_VERSION = "1.0.0" as const;
export type EngineId = "cad-2d" | "geometry-3d" | "parametric" | "structural";
export interface EngineDescriptor { id: EngineId; name: string; version: string; contractVersion: typeof ENGINE_CONTRACT_VERSION; capabilities: readonly string[] }
export interface ModelContext { projectId: string; projectRevision: string; units: "mm" }
export interface EngineIssue { code: string; message: string; severity: "info" | "warning" | "error"; entityIds?: readonly string[] }
export interface EngineResponse<T> { status: "completed" | "partial" | "rejected"; data?: T; issues: readonly EngineIssue[] }
export interface Vec2 { x: number; y: number }
export interface Vec3 { x: number; y: number; z: number }
export interface Bounds3 { min: Vec3; max: Vec3 }
export interface LayerDefinition { id: string; name: string; visible: boolean; locked: boolean }

// MOTOR 2D
export type Cad2DCommand = { type: "move"; entityId: string; delta: Vec2 } | { type: "delete"; entityIds: readonly string[] } | { type: "set-layer-visibility"; layerId: string; visible: boolean };
export interface Dimension2D { id: string; kind: "linear" | "aligned" | "angular" | "diameter" | "radius"; entityIds: readonly string[]; valueMm?: number; textOverride?: string }
export interface SheetDefinition { id: string; format: "A0" | "A1" | "A2" | "A3" | "A4"; orientation: "portrait" | "landscape"; scale: string; title: string; projectReference?: string }
export interface Cad2DEngine { descriptor: EngineDescriptor & { id: "cad-2d" }; execute(context: ModelContext, commands: readonly Cad2DCommand[]): Promise<EngineResponse<{ revision: string }>>; setLayers(context: ModelContext, layers: readonly LayerDefinition[]): Promise<EngineResponse<void>>; createDimension(context: ModelContext, dimension: Dimension2D): Promise<EngineResponse<Dimension2D>>; exportSheet(context: ModelContext, sheet: SheetDefinition, format: "svg" | "dxf" | "pdf" | "png"): Promise<EngineResponse<{ mimeType: string; content: string }>> }

// MOTOR 3D
export interface ProfileSection { id: string; designation: string; source: "user" | "manufacturer" | "library"; validationStatus: "unverified" | "reviewed" | "verified"; properties: Readonly<Record<string, number>> }
export interface SolidDefinition { id: string; sourceEntityId: string; kind: "extrusion" | "box" | "revolved" | "imported"; bounds: Bounds3; profileId?: string }
export interface AssemblyMember { componentId: string; solidId: string; translation: Vec3; rotationDeg: Vec3 }
export interface AssemblyDefinition { id: string; name: string; members: readonly AssemblyMember[] }
export interface Geometry3DEngine { descriptor: EngineDescriptor & { id: "geometry-3d" }; createSolid(context: ModelContext, definition: SolidDefinition): Promise<EngineResponse<{ solidId: string }>>; createAssembly(context: ModelContext, assembly: AssemblyDefinition): Promise<EngineResponse<{ assemblyId: string }>>; exportGeometry(context: ModelContext, entityIds: readonly string[], format: "step" | "iges" | "stl" | "glb"): Promise<EngineResponse<{ mimeType: string; content: string }>> }

// MOTOR PARAMETRICO
export type RackTypology = "conventional" | "drive-in" | "mobile" | "shuttle" | "cantilever" | "pallet-live" | "push-back" | "picking" | "mezzanine" | "asrs";
export interface ParameterDefinition { id: string; label: string; unit: "mm" | "count" | "boolean" | "text"; required: boolean; minimum?: number; maximum?: number; defaultValue?: number | boolean | string }
export interface ParametricDefinition { id: string; typology: RackTypology; name: string; version: string; parameters: readonly ParameterDefinition[] }
export interface ParametricInstance { id: string; definitionId: string; values: Readonly<Record<string, number | boolean | string>>; generatedEntityIds: readonly string[] }
export interface ParametricEngine { descriptor: EngineDescriptor & { id: "parametric" }; listDefinitions(): Promise<readonly ParametricDefinition[]>; validate(instance: ParametricInstance): Promise<EngineResponse<{ normalizedValues: ParametricInstance["values"] }>>; regenerate(context: ModelContext, instance: ParametricInstance): Promise<EngineResponse<ParametricInstance>> }

// MOTOR DE CALCULO: modelo de análisis separado de las primitivas de pantalla.
export interface StructuralNode { id: string; position: Vec3; sourceEntityId?: string }
export interface StructuralElement { id: string; kind: "truss" | "beam" | "column" | "shell"; startNodeId: string; endNodeId: string; materialId: string; sectionId: string; sourceEntityIds: readonly string[] }
export interface StructuralAction { id: string; kind: "point" | "distributed" | "moment" | "imperfection"; values: Readonly<Record<string, number>>; source: string }
export interface StructuralCombination { id: string; name: string; factors: Readonly<Record<string, number>>; limitState: "ULS" | "SLS"; standardReference?: string }
export interface StructuralModel { id: string; context: ModelContext; nodes: readonly StructuralNode[]; elements: readonly StructuralElement[]; actions: readonly StructuralAction[]; combinations: readonly StructuralCombination[]; assumptions: readonly string[] }
export interface StructuralCheck { id: string; title: string; standardReference: string; equation: string; inputs: Readonly<Record<string, number | string>>; result: number; unit: string; utilization?: number; status: "not-evaluated" | "pass" | "fail" | "review-required" }
export interface StructuralAnalysisResult { modelId: string; solver: string; solverVersion: string; displacements: Readonly<Record<string, Vec3>>; reactions: Readonly<Record<string, Vec3>>; checks: readonly StructuralCheck[]; assumptions: readonly string[]; warnings: readonly string[] }
export interface StructuralEngine { descriptor: EngineDescriptor & { id: "structural" }; buildModel(context: ModelContext, sourceEntityIds: readonly string[]): Promise<EngineResponse<StructuralModel>>; analyze(model: StructuralModel): Promise<EngineResponse<StructuralAnalysisResult>>; verify(model: StructuralModel, analysis: StructuralAnalysisResult): Promise<EngineResponse<readonly StructuralCheck[]>> }

// Un resultado de cálculo no equivale a aprobación ni certificación.