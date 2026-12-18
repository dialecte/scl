// Public types for the lifecycle report/apply surface — the contract a consumer (e.g. a
// merge-review UI) types against when calling `query.lifecycle.report` /
// `tx.lifecycle.apply`. The runtime `lifecycle` extension object is registered via
// `createSclProject`; only its types are re-exported here — aggregated from each
// sub-domain's own `public.ts`.

export type {
	AttributeChange,
	BaseVersionRefusal,
	BaseVersionVerdict,
	DecisionGroup,
	DecisionMap,
	DiffChange,
	DiffNode,
	DiffReport,
	DiffSummary,
	GroupDecision,
	KeptAttributeChange,
	KeptAttributeReason,
	OutsideReference,
	RemovalSideEffect,
	RevisionNotRaised,
	ConfRevNotRaised,
	TemplateBaseComparison,
	TemplateBaseSetAsideReason,
	TextChange,
	VersionPart,
	ReportedElement,
	ReportTarget,
	ReportTargetField,
	ReportWarning,
	ImplementationConflicts,
	LostEngineering,
	RegistrationEnd,
	SpecificationConflict,
	SpecificationMismatch,
	SupervisionEnd,
	SupervisionRefusal,
} from './engine/public'
export { baseVersionVerdict, namesBaseVersion } from './engine/public'
export { findComposedFunctionRefs } from './instance/composed-functions'
export type { InputProposal } from './engine/diff.types'

export type {
	AttributeEditability,
	ConstraintViolation,
	EditableAttribute,
	IdentityCollision,
	MakeUniqueParams,
	PlacementResolution,
} from './constraints/public'

export type {
	AfterApplyHook,
	BoundLogicalNodeTypes,
	IedCollisions,
	InputProposals,
	Keep,
	Keeps,
	NotPermittedRule,
	ReferencesByName,
	SharedFunctions,
	LifecycleApplyParams,
	LifecycleReportParams,
	Resolution,
	LifecycleScenario,
	LifecycleTarget,
	LifecycleVerb,
	TakeOver,
	TakeOvers,
} from './contract.types'

export type { AppliedInstance, AppliedInstances, AppliedPlacement, ApplyResult } from './apply'

export type {
	AddressChoice,
	AsdExtractOptions,
	CarryChoice,
	ExtractOptions,
	ExtractWarning,
	FsdExtractOptions,
	FunctionPlacement,
	FunctionSection,
	FunctionSections,
	IedSelection,
	IedSelectionRule,
	SsdExtractFileType,
	SsdExtractOptions,
	SsdExtractResult,
	TemplateLink,
} from './extract/transaction/extract.types'
export { ALL_BOUND_IEDS, TEMPLATE_IED_SELECTION } from './extract/transaction/ssd.constants'

export type {
	DecisionMapping,
	MappingCandidate,
	MappingKind,
	DecisionMappings,
	MappingReason,
	ReportMapping,
} from './mapping'

export { presentationScope, SSD_TEMPLATE_FILE_TYPES } from './report/public'
export type { PresentationScope } from './report/public'

export type {
	SourceRoot,
	SourceRootCandidate,
	SourceRootRef,
	SourceRootUnsupported,
	SourceRootVerb,
} from './source-root'

export type {
	IedScenario,
	IedScenarioOfParams,
	LayerScenario,
	LayerScenarioOfParams,
} from './scenario-of'
export type {
	LifecycleRefusal,
	LifecycleRefusalCode,
	LifecycleRefusalReason,
	Refused as LifecycleRefused,
} from './refusal.types'

export { TEMPLATE_UUID_WARNING_INFO } from './validate'
export type {
	TemplateUuidWarning,
	TemplateUuidWarningCode,
	TemplateUuidWarningInfo,
} from './validate'

export type { ConnectionLanding, ConnectionLandings } from './layers/ied/connection-landings.types'
export type {
	BoundIed,
	BoundIedAssignment,
	BoundIeds,
	BoundIedsParams,
	BoundLNodes,
	IedClassification,
	IedClassificationBasis,
	IedKind,
	ImplementationConflictsParams,
	ProjectImplementationConflicts,
} from './ied/public'
export type {
	CidExtractParams,
	CidSenderAdded,
	ClientRefs,
	IedExtractBase,
	IedExtractParams,
	IedExtractResult,
	IidExtractParams,
	InteractingIeds,
	IsdExtractParams,
} from './extract/transaction/ied.types'
export type {
	IedExportFileType,
	IedExportOption,
	IedExportRefusal,
} from './extract/query/export-options.types'

export type {
	ApplyMoveParams,
	MoveAnchorRefusalKey,
	MovedElement,
	MoveRefusal,
	KeyTaken,
	MoveReport,
	ReportMoveParams,
} from './move/public'
export type { CopyUnbind, CopyWrite } from './copy/copy.types'
