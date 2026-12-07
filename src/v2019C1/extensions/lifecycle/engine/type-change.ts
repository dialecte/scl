import { FOLLOWED_TYPE_REFERENCES } from './type-change.constants'

import { toRawRecord } from '@dialecte/core/helpers'

import { elementSignature } from '@/v2019C1/extensions/signature/query'
import { readAttribute } from '@/v2019C1/helpers'

import type { AttributeChange } from './diff.types'
import type { TypeComparison, TypeSignaturesOfSide } from './type-change.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/** A fresh comparison run: nothing read yet on either side. */
export function createTypeComparison(): TypeComparison {
	return {
		source: { signatures: new Map(), byId: new Map(), recordsByTag: new Map() },
		target: { signatures: new Map(), byId: new Map(), recordsByTag: new Map() },
	}
}

/**
 * The type references of a matched element whose type the template gives other content than the project's: each type
 * is read in its own document and compared by what it holds (its signature, ids left out, the types it names folded
 * in), so an equal type under another id is no change and another type under the same id is one. `before` is the id
 * the instance names, `after` the id the template names. A template naming no type clears the instance's; a template
 * naming a type its own document lacks brings nothing.
 */
export async function typeChangesOf(
	sourceQuery: Core.Query<Config>,
	params: {
		targetQuery: Core.Query<Config>
		sourceNode: AnyTreeRecord
		instanceNode: AnyTreeRecord
		comparison: TypeComparison
	},
): Promise<AttributeChange[]> {
	const { targetQuery, sourceNode, instanceNode, comparison } = params
	const changes: AttributeChange[] = []
	for (const { attribute, target } of FOLLOWED_TYPE_REFERENCES.get(instanceNode.tagName) ?? []) {
		const after =
			readAttribute({ record: sourceNode, name: attribute, defaults: 'none' }) || undefined
		const before =
			readAttribute({ record: instanceNode, name: attribute, defaults: 'none' }) || undefined
		if (!after) {
			if (before) changes.push({ name: attribute, before, after })
			continue
		}
		const templateType = await signatureOf(sourceQuery, {
			side: comparison.source,
			tagName: target,
			id: after,
		})
		if (templateType === undefined) continue
		const instanceType = before
			? await signatureOf(targetQuery, { side: comparison.target, tagName: target, id: before })
			: undefined
		if (instanceType !== templateType) changes.push({ name: attribute, before, after })
	}
	return changes
}

/**
 * Whether the type of `tagName` the template names by `sourceId` and the one the project names by `instanceId` hold the
 * same content (see `typeChangesOf`): an equal type under another id is the same type, another type under the same id is
 * not. False when either document lacks the type.
 */
export async function sameTypeAcross(
	sourceQuery: Core.Query<Config>,
	params: {
		targetQuery: Core.Query<Config>
		tagName: string
		sourceId: string
		instanceId: string
		comparison: TypeComparison
	},
): Promise<boolean> {
	const { targetQuery, tagName, comparison } = params
	const templateType = await signatureOf(sourceQuery, {
		side: comparison.source,
		tagName,
		id: params.sourceId,
	})
	const instanceType = await signatureOf(targetQuery, {
		side: comparison.target,
		tagName,
		id: params.instanceId,
	})
	return templateType !== undefined && templateType === instanceType
}

/** The types of a tag a document holds, by id, read once per comparison side (the first of an id kept). */
async function typeRecordsOf(
	query: Core.Query<Config>,
	params: { side: TypeSignaturesOfSide; tagName: string },
): Promise<ReadonlyMap<string, AnyRawRecord>> {
	const { side, tagName } = params
	const known = side.recordsByTag.get(tagName)
	if (known) return known
	const byId = new Map<string, AnyRawRecord>()
	for (const found of await query.getRecordsByTagName(tagName as Scl.ElementsOf)) {
		const record = toRawRecord(found) as AnyRawRecord
		const id = readAttribute({ record, name: 'id', defaults: 'none' })
		if (id && !byId.has(id)) byId.set(id, record)
	}
	// dialecte-allow argument-mutation: the comparison's cache of one side, filled as it reads, as `byId`
	side.recordsByTag.set(tagName, byId)
	return byId
}

/** The signature of the type of `tagName` under `id` in a document, `undefined` when it holds none. */
async function signatureOf(
	query: Core.Query<Config>,
	params: { side: TypeSignaturesOfSide; tagName: string; id: string },
): Promise<string | undefined> {
	const { side, tagName, id } = params
	const key = `${tagName}#${id}`
	if (side.byId.has(key)) return side.byId.get(key)
	const record = (await typeRecordsOf(query, { side, tagName })).get(id)
	const signature = record
		? await elementSignature(query, {
				ref: { tagName, id: record.id } as Scl.Ref<Scl.ElementsOf>,
				resolveReferences: true,
				signatureCache: side.signatures,
			})
		: undefined
	side.byId.set(key, signature)
	return signature
}
