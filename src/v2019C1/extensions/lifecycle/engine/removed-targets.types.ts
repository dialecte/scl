import type { RemovalBase } from './removal-base.types'
import type { TargetLineages } from './target-lineages.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/** The uuids of the project's elements this update removes: what a reference of the project may name and go with. */
export type RemovedTargets = ReadonlySet<string>

export type ReadRemovedTargetsParams = {
	/** The project's document: what is below a function tells whether it was placed from a file of its own. */
	targetQuery: Core.Query<Config> | Core.Transaction<Config>
	/** The newer version's document: what it still holds of each satellite tag, read once. */
	sourceQuery: Core.Query<Config>
	/** The newer version's subtree. */
	sourceTree: AnyTreeRecord
	/** The project's instance subtree. */
	instanceTree: AnyTreeRecord
	/** The uuids the newer version's subtree holds. */
	sourceUuids: ReadonlySet<string>
	matchKey: MatchKey
	removalBase: RemovalBase
	/** The lineage of what the instance's references name, read once for the walk. */
	targetLineages: TargetLineages
	/** The project keeps its own supervision logical nodes. */
	keepsSupervision: boolean
	/** The ids of the instance elements the key pass paired with a source element: never removed. */
	pairedInstanceIds: ReadonlySet<string>
}

export type NamesRemovedTargetParams = {
	/** A reference of the instance: its tag and its attributes. */
	node: Pick<AnyTreeRecord, 'tagName' | 'attributes'>
	removedTargets: RemovedTargets
}

/** A reference a satellite holds naming an element of what it serves: its container's tag, its tag, its uuid attribute. */
export type SatelliteBackReference = {
	container: Scl.ElementsOf
	referenceTag: Scl.ElementsOf
	uuidAttribute: string
}
