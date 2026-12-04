import type { AcceptedIds } from './decide.types'
import type { RemovalBase } from './removal-base.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * An SCL `Private` of an element, compared with the other side's of its `type`: `leaf` holds text or nothing, `opaque`
 * holds XML of other namespaces only (a vendor's). A wrapper holding an element the definition knows (the extension's)
 * is walked and never compared.
 */
export type ComparedWrapper = {
	record: AnyTrackedRecord
	type: string
	kind: 'leaf' | 'opaque'
	/** What an opaque wrapper holds, as the tree shows it; none for a leaf. */
	elements: AnyTreeRecord[]
}

/** A wrapper of the template, and the instance's of its type not paired yet, if any. */
export type WrapperPair = {
	source: ComparedWrapper
	instance: ComparedWrapper | undefined
	/** One side holds more than one compared wrapper of this type under the element. */
	twins: boolean
	/** The project deleted the wrapper and the newer version changed it: the addition waits for a decision. */
	waits?: 'deleted-but-changed'
}

/** The wrappers of a matched element paired by `type`, in order, and the instance's left unpaired. */
export type WrapperPairing = {
	pairs: WrapperPair[]
	unpaired: ComparedWrapper[]
	sourceWrappers: ComparedWrapper[]
	instanceWrappers: ComparedWrapper[]
}

/** An instance wrapper the update removes; it waits for a decision when the project changed it. */
export type RemovedWrapper = ComparedWrapper & { waits?: 'removed-but-changed' }

/** What an update does with the wrappers of a matched element: see `planWrappers`. */
export type WrapperPlan = {
	pairs: WrapperPair[]
	removed: RemovedWrapper[]
}

export type PairWrappersParams = {
	targetQuery: Core.Query<Config> | Core.Transaction<Config>
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
}

export type DiffPrivateWrappersParams = PairWrappersParams & {
	removalBase: RemovalBase
	/** The `type`s of the Privates the newer version's IED holds, read once per run: see `readOwnerTypes`. */
	ownerTypes: ReadonlySet<string>
}

export type ReconcilePrivateWrappersParams = {
	sourceQuery: Core.Query<Config>
	sourceNode: AnyTreeRecord
	instanceRecord: AnyTreeRecord
	accepted: AcceptedIds | undefined
	removalBase: RemovalBase
	ownerTypes: ReadonlySet<string>
}

export type ReadWrappersParams = {
	element: AnyTreeRecord
}

export type WrapperNodeParams = {
	pair: WrapperPair
}

export type OwnerTypesParams = {
	/** The document the newer version is read from. */
	sourceQuery: Core.Query<Config> | Core.Transaction<Config>
	/** The newer version's IED subtree: the only place the device's own types are read from. */
	tree: AnyTreeRecord
}

/** The reference to a wrapper the tree shows only as the parent of what it holds. */
export type WrapperRef = { tagName: string; id: string }

export type RemovedWrapperNodeParams = {
	wrapper: RemovedWrapper
}

export type AddWrapperParams = {
	sourceQuery: Core.Query<Config>
	source: ComparedWrapper
	instanceRecord: AnyTreeRecord
}

export type ReplaceWrapperParams = {
	sourceQuery: Core.Query<Config>
	source: ComparedWrapper
	instance: ComparedWrapper
}

export type CopyElementsParams = {
	sourceQuery: Core.Query<Config>
	source: ComparedWrapper
	target: AnyRawRecord
}

export type CountOfTypeParams = {
	wrappers: readonly ComparedWrapper[]
	type: string
}

export type PairByTypeParams = {
	left: readonly ComparedWrapper[]
	right: readonly ComparedWrapper[]
}

/** Each wrapper on the left with the first of its `type` on the right not paired yet, and the right left over. */
export type TypePairing = {
	pairs: { left: ComparedWrapper; right: ComparedWrapper | undefined }[]
	unpaired: ComparedWrapper[]
}

export type BaseWrappersOfParams = {
	removalBase: RemovalBase
	node: AnyTreeRecord
	side: 'theirs' | 'project'
}

export type FingerprintOfParams = {
	wrapper: ComparedWrapper
}

export type AttributeChangesParams = {
	source: AnyTrackedRecord
	instance: AnyTrackedRecord
}

export type ContentSignatureParams = {
	elements: AnyTreeRecord[]
}

export type ElementSignatureParams = {
	element: AnyTreeRecord
}

/** An element whose children the walk reads. */
export type WalkNodeParams = {
	node: AnyTreeRecord
}

export type HeldElements = {
	wrapper: WrapperRef
	elements: AnyTreeRecord[]
}

export type HoldsKnownElementParams = {
	element: AnyTreeRecord
}
