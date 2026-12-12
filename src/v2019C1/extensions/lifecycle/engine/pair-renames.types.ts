import type { ObjectReferenceRename } from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** The renames from the names of the version the IED was placed from, and of the newer version, to the project's. */
export type PairedRenames = {
	/** The project's IED: the only one the renames move values of. */
	iedId: string
	base: readonly ObjectReferenceRename[]
	theirs: readonly ObjectReferenceRename[]
}

export type PairRenamesParams = {
	projectTree: AnyTreeRecord
	baseById: ReadonlyMap<string, AnyTreeRecord>
	theirsById: ReadonlyMap<string, AnyTreeRecord>
	projectToBase: ReadonlyMap<string, string>
	theirsToBase: ReadonlyMap<string, string>
}
