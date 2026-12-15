// Public types for the lifecycle `engine` domain — the diff/decision contract the
// report/apply surface is built on.

export type {
	AttributeChange,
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
	OrderChange,
	ConfRevBump,
	ReportedElement,
	ReportTarget,
	ReportTargetField,
	ReportWarning,
} from './diff.types'
export type { ChangeOwner, ChangeOwnership, IedToolRestriction } from './change-ownership.types'
export type { DecisionPolicy } from './decision-policy.types'
export type { SupervisionRefusal } from './supervision-admission.types'
export type {
	ImplementationConflicts,
	LostEngineering,
	RegistrationEnd,
	SpecificationConflict,
	SpecificationMismatch,
	SupervisionEnd,
} from '../layers/ied/implementation-conflicts.types'
export { baseVersionVerdict, namesBaseVersion } from './template-base-check'
export type {
	BaseVersionRefusal,
	BaseVersionVerdict,
	VersionPart,
} from './template-base-check.types'
