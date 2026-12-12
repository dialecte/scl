import { visibleAttributes } from './visible-attributes'

import { readAttributes } from '@/v2019C1/helpers'

import type { BasePairing } from './base-pairing.types'
import type { BaseAttributesOfParams, BaseTextOfParams, PairedIds } from './base-value.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The pairs of an update, the newer version's record id with the project's: the IED root, then every element the walk
 * pinned to a project element. The base of a pair is reached through the newer version's id (`theirsToBase`).
 */
export function pairedIdsOf(pairing: BasePairing): PairedIds[] {
	const baseToProject = new Map(
		[...pairing.projectToBase].map(([project, base]) => [base, project]),
	)
	const rootProject = baseToProject.get(pairing.theirsToBase.get(pairing.theirsRoot.id) ?? '')
	return [
		...(rootProject ? [[pairing.theirsRoot.id, rootProject] as PairedIds] : []),
		...[...pairing.pinned].flatMap(([theirsId, projectId]): PairedIds[] =>
			projectId ? [[theirsId, projectId]] : [],
		),
	]
}

/** The base's record of a pair, reached through the newer version's. */
export function baseRecordOf(params: BaseTextOfParams): AnyTreeRecord | undefined {
	const { pairing, instanceNode } = params
	return pairing.baseById.get(pairing.theirsToBase.get(instanceNode.id) ?? '')
}

/** The text of the base's `Val` of a pair, when the base holds one; else the value the base's type gives an instance both sides added. */
export function baseTextOf(params: BaseTextOfParams): string | undefined {
	return (
		baseRecordOf(params)?.value.trim() ?? params.pairing.baseEffective.get(params.instanceNode.id)
	)
}

/**
 * The base's visible attributes of a pair (what the walk compares: schema defaults folded, names a uuid twin or the
 * project's names leave out dropped), read as the newer version's and the project's are.
 */
export function baseAttributesOf(params: BaseAttributesOfParams): Record<string, string> {
	const { instanceNode, namesFollow } = params
	const base = baseRecordOf(params)
	if (!base) return {}
	return visibleAttributes({
		record: base,
		attributes: readAttributes({ record: base, defaults: 'none' }),
		counterpartAttributes: readAttributes({ record: instanceNode, defaults: 'none' }),
		namesFollow,
	})
}
