import type { Scl } from '@/v2019C1/config'
import type { KeptRegistrationReason } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.types'
import type { SupervisionRefusal } from '@/v2019C1/extensions/lifecycle/engine/supervision-admission.types'

/** Why what implements an LNode does not satisfy what it specifies. */
export type SpecificationMismatch =
	/**
	 * The class its specified naming keeps (`LNodeSpecNaming@sLnClass`) is not the bound logical node's. None without a
	 * specified naming holding a class.
	 */
	| { kind: 'ln-class'; specified: string; implemented: string }
	/**
	 * A `DOS` / `SDS` / `DAS` names data the type of the logical node implementing it does not hold: by its own mapping
	 * (`mappedLnUuid`, `mappedDoName` / `mappedDaName`), else the one of the `DOS` / `SDS` above it, else its default
	 * (the bound logical node, its name).
	 * `logicalNode` is the one its mapping resolves to, `dataPath` one segment per DO / SDO / DA / BDA, an array element
	 * without its index.
	 */
	| {
			kind: 'data-missing'
			data: Scl.Ref<'DOS' | 'SDS' | 'DAS'>
			logicalNode: Scl.Ref<'LN' | 'LN0'>
			dataPath: readonly string[]
	  }
	/**
	 * A data object (or sub data object) of the specified type is not in the bound logical node's type. The specified
	 * type: the LNode's own `lnType`, else the type of the specification IED's logical node its specified naming names
	 * (`specifiedOn`).
	 */
	| {
			kind: 'type-data-missing'
			lnType: string
			specifiedOn?: Scl.Ref<'LN' | 'LN0'>
			dataPath: readonly string[]
	  }

/** An LNode whose implementation does not satisfy its specification, and why. */
export type SpecificationConflict = {
	lnode: Scl.Ref<'LNode'>
	/**
	 * The logical node the LNode is bound to and the name of its IED, as the project holds them (an update keeps the
	 * id). Absent for an LNode on no IED, checked for its own mapped data only.
	 */
	logicalNode?: Scl.Ref<'LN' | 'LN0'>
	ied?: string
	mismatches: readonly SpecificationMismatch[]
	/**
	 * In a report only: the groups whose changes bring it (the groups retyping or reclassing the logical node each of its
	 * mismatches reads); it holds once every one is accepted. Never empty there.
	 */
	groupIds?: readonly string[]
}

/**
 * A registration on a control block that an ended subscription leaves unused, as the commit's bookkeeping treats it:
 * removed (`deleted`) or cleared to its IED (`cleared`), or left as it is (`leftAsIs`, the reason the commit gives).
 */
export type RegistrationEnd =
	| {
			element: Scl.Ref<'IEDName' | 'ClientLN'>
			/** The name of the IED holding the control block. */
			ied: string
			effect: 'deleted' | 'cleared'
	  }
	| {
			element: Scl.Ref<'IEDName' | 'ClientLN'>
			/** The name of the IED holding the control block. */
			ied: string
			/** Why the commit leaves it: the publisher holds the `fix` engineering right, or the client's position counts. */
			leftAsIs: KeptRegistrationReason
	  }

/** A supervision value (`setSrcRef`) an ended subscription clears, its logical node staying. */
export type SupervisionEnd = {
	logicalNode: Scl.Ref<'LN'>
	value: Scl.Ref<'Val'>
}

/**
 * System engineering of the project an IED update loses once its groups are accepted. Each restates what the report
 * already decides (a removal, a `names-deleted-data` group, a forced removal, an `otherIedImpacts` entry); the only new
 * facts are the registrations and supervision values the commit's bookkeeping removes or clears, shown before it.
 */
export type LostEngineering =
	/**
	 * An input of the updated IED, bound to a source, that the newer file drops (itself, or an element holding it): its
	 * binding and subscription go.
	 */
	| {
			kind: 'input-dropped'
			input: Scl.Ref<'ExtRef'>
			groupIds: readonly string[]
			registrations: readonly RegistrationEnd[]
			supervisions: readonly SupervisionEnd[]
	  }
	/** An input of another IED whose subscription to the updated IED ends: its `otherIedImpacts` entries, restated. */
	| {
			kind: 'subscription-lost'
			input: Scl.Ref<'ExtRef'>
			/** The name of the IED holding the input. */
			ied: string
			effect: 'cleared' | 'deleted'
			groupIds: readonly string[]
			registrations: readonly RegistrationEnd[]
			supervisions: readonly SupervisionEnd[]
	  }
	/** A data set entry of the updated IED the project holds that the update removes; the reason is the report's own. */
	| {
			kind: 'entry-removed'
			entry: Scl.Ref<'FCDA'>
			dataSet: Scl.Ref<'DataSet'>
			reason: 'names-deleted-data' | 'data-set-fixed' | 'data-set-over-max'
			groupIds: readonly string[]
	  }
	/** A supervision logical node the project made that the device's `SupSubscription` refuses. */
	| {
			kind: 'supervision-removed'
			logicalNode: Scl.Ref<'LN'>
			reason: SupervisionRefusal
			/** The control block reference its `setSrcRef` holds, when it holds one: the supervision that goes. */
			supervised?: string
			groupIds: readonly string[]
	  }

/**
 * What an IED update leaves short of what the project specifies, binding kept, and the system engineering it loses:
 * listed, nothing decided.
 */
export type ImplementationConflicts = {
	/** The LNodes whose implementation no longer satisfies their specification, in document order of the LNode. */
	specifications: readonly SpecificationConflict[]
	/**
	 * The system engineering the update loses, by kind (dropped inputs, subscriptions lost, entries removed, supervisions
	 * removed), each kind in document order. `groupIds`: the groups that make it hold once every one is accepted.
	 */
	lost: readonly LostEngineering[]
}
