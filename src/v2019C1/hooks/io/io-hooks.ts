import { createImportPathIndexBuilder } from './import-path-index'
import { createImportStepProgress } from './import-step-progress'
import { createImportUuids } from './import-uuids'
import { LOCAL_NAME_RESOLUTIONS } from './io-hooks.constants'

import {
	REFERENCE_TAG_NAMES,
	TARGET_ELEMENT_TYPES,
	UUID_REFERENCE_PAIRS,
} from '@/v2019C1/constants'
import { createDataTypeIndex } from '@/v2019C1/extensions/data-model/query/create-data-type-index'
import { splitDataPath } from '@/v2019C1/extensions/data-model/query/split-data-path'
import { MAPPED_NAME_REFS, RESOLUTION_TYPE } from '@/v2019C1/extensions/reference/constants'
import { SIGNAL_TAG_NAMES } from '@/v2019C1/extensions/reference/constants/path-extraction'
import { buildMappedLNodePath } from '@/v2019C1/extensions/reference/query/build/build-mapped-lnode-path'
import {
	composeDerivedAttributes,
	derivedAttributesFollowing,
} from '@/v2019C1/extensions/reference/query/build/compose-derived-attributes'
import { composeReferencePath } from '@/v2019C1/extensions/reference/query/build/compose-reference-path'
import { dataCompanionsOf } from '@/v2019C1/extensions/reference/query/build/data-companions'
import {
	functionBaseOf,
	isFunctionScoped,
} from '@/v2019C1/extensions/reference/query/build/function-scope'
import { nameScopeOf } from '@/v2019C1/extensions/reference/query/build/name-scope'
import { buildPathFromAncestry } from '@/v2019C1/extensions/reference/query/build/path-segment'
import { parseReferencePath } from '@/v2019C1/extensions/reference/query/resolve/parse-path'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { namesGroundedNode } from '@/v2019C1/helpers/grounded-node'
import {
	ambiguousReferenceDiagnostic,
	dataPathNotSplitDiagnostic,
	exclusiveReferenceGroupsDiagnostic,
	incoherentPathNamesDiagnostic,
	incoherentReferenceDiagnostic,
	incoherentReferenceRelated,
	unresolvedReferenceDiagnostic,
	unsupportedXPathDiagnostic,
	unwrittenReferencePathDiagnostic,
	redundantLNodeUuidDiagnostic,
} from '@/v2019C1/hooks/io/import-diagnostic-builders'
import { createSpecNamingImport } from '@/v2019C1/hooks/io/lnode-spec-naming-import'
import { createMappedDataImport } from '@/v2019C1/hooks/io/mapped-data-import'
import { createTupleReferenceImport } from '@/v2019C1/hooks/io/tuple-reference-import'
import { unwrittenPathReason } from '@/v2019C1/hooks/io/unwritten-path-reason'
import { exclusiveGroupsHeld } from '@/v2019C1/hooks/shared/exclusive-groups'
import { namesLNode, strayLNodeUuidOf } from '@/v2019C1/hooks/shared/stray-lnode-uuid'

import type {
	AttributeChanges,
	CollectedElement,
	CollectedTarget,
	ImportPathIndex,
	PendingPathFill,
	PendingResolution,
	SclBeforeImportRecordParams,
	SclImportSession,
	SclImportSessionOptions,
	ExclusiveGroupsHeld,
} from './io-hooks.types'
import type {
	DataPathNotSplitDiagnostic,
	DiagnosticAttributeRef,
	SclImportDiagnostic,
	UnsupportedXPathDiagnostic,
	UnwrittenReferencePathDiagnostic,
	UnwrittenReferencePathReason,
} from '@/v2019C1/errors/import-diagnostics.types'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'
import type { DerivedAttributeValue, ReferencePair } from '@/v2019C1/extensions/reference'
import type {
	ElementPath,
	PathSegmentWithRef,
	ReferrerContext,
} from '@/v2019C1/extensions/reference/query/build'
import type {
	AfterImportContext,
	AfterImportResult,
	AnyRawRecord,
	ImportSessionParams,
	RecordPatch,
} from '@dialecte/core'

/**
 * The import session of one SCL file (see `createSclImportSessionWith`): told the file's content hash, it derives the
 * uuids the file leaves out.
 */
export function createSclImportSession(params?: ImportSessionParams): SclImportSession {
	return createSclImportSessionWith({ contentHash: params?.contentHash })
}

/**
 * Creates the import session of one SCL file: UUID reference resolution, and what the import has
 * to say about the file. Core creates one per file imported, so what it collects is that file's
 * only and nothing is reset by hand. The import is two-pass:
 *
 * **Pass 1 — `beforeImportRecord`** (called once per record, in document order):
 *
 * Records arrive already standardized, so any `uuid` enforced by
 * `afterStandardizedRecord` is already present. For each record:
 * 0. Given the file's content hash (`contentHash`), a uuid the file left out is replaced first by one derived from the
 *    hash and the record's place (`createImportUuids`): what follows reads, and core stores, that record.
 * 1. If it is a *target* element (e.g. `Function`), keep it with its ancestry.
 * 2. If it is a *reference* element (e.g. `FunctionRef`) written with a path, keep it as a
 *    pending resolution. Nothing is parsed yet: a path names an LNode by its `LNodeSpecNaming`,
 *    which the file may give after the elements below the LNode.
 *
 * After processing these two XML records:
 * ```xml
 * <Function name="Fn1" uuid="abc-123" />   <!-- ancestor: S1 > Bay1 > VoltLevel1 -->
 * <FunctionRef function="S1/Bay1/VoltLevel1/Fn1" />
 * ```
 * The internal state is:
 * ```
 * pathIndex         = { "S1/Bay1/VoltLevel1/Fn1": "abc-123" }
 * pendingResolutions = [{ recordId: "ref-id", uuidAttributeName: "functionUuid",
 *                         lookupKey: "S1/Bay1/VoltLevel1/Fn1" }]
 * ```
 *
 * **Pass 2 — `afterImport`** (called once, after all records): every target is indexed under
 * its path (`buildImportPathIndex`), then each pending resolution is parsed and looked up:
 * ```
 * "S1/Bay1/VoltLevel1/Fn1" → "abc-123"   ✓ resolved
 * ```
 * Returns an update instruction:
 * ```
 * { recordId: "ref-id", attributes: [{ name: "functionUuid", value: "abc-123" }] }
 * ```
 * The import pipeline bulk-applies these updates, so the stored `FunctionRef` record
 * ends up with both `function="S1/Bay1/VoltLevel1/Fn1"` and `functionUuid="abc-123"`.
 *
 * Unresolvable references (path not in index) produce an `unresolved-reference` diagnostic
 * instead of an update.
 *
 * Uuids are derived only with both `options.contentHash` and each record's `parsedAttributes`: a caller handing records
 * without them gets the uuids the hooks filled, as before.
 */
export function createSclImportSessionWith(options: SclImportSessionOptions): SclImportSession {
	const targets: CollectedTarget[] = []
	const pendingResolutions: PendingResolution[] = []
	const pendingPathFills: PendingPathFill[] = []
	const xpathDiagnostics: UnsupportedXPathDiagnostic[] = []
	const heldBoth: ExclusiveGroupsHeld[] = []
	const ownPathElements: CollectedElement[] = []
	const mappedDataImport = createMappedDataImport()
	const specNamingImport = createSpecNamingImport()
	const tupleReferenceImport = createTupleReferenceImport()
	const dataTypeIndex = createDataTypeIndex()

	const importUuids =
		options.contentHash === undefined
			? undefined
			: createImportUuids({ contentHash: options.contentHash })

	// the uuid is derived first: every collector reads the record that is stored
	function beforeImportRecord(params: SclBeforeImportRecordParams): AnyRawRecord | void {
		const stored = importUuids?.recordAtClose(params) ?? params.record
		collectRecord({ record: stored, ancestry: params.ancestry })
		if (stored !== params.record) return stored
	}

	function collectRecord(params: {
		record: AnyRawRecord
		ancestry: readonly AnyRawRecord[]
	}): void {
		const { record, ancestry } = params
		const { tagName } = record
		mappedDataImport.collect({ record, ancestry })
		specNamingImport.collect({ record, ancestry })
		tupleReferenceImport.collect({ record, ancestry })
		dataTypeIndex.add({ record, ancestry })

		// The record is already standardized, so afterStandardizedRecord has
		// enforced a uuid where the element supports one — just read it.
		const uuid = readAttribute({ record, name: 'uuid' })
		if (uuid && TARGET_ELEMENT_TYPES.has(tagName)) {
			targets.push({ record, ancestry: [...ancestry], uuid })
		}
		if (derivedAttributesFollowing({ tagName, follows: 'self' })) {
			ownPathElements.push({ record, ancestry: [...ancestry] })
		}

		if (!REFERENCE_TAG_NAMES.has(tagName)) return
		// DOS / SDS / DAS mapped data is resolved by its own rules once the pass is over.
		if (MAPPED_NAME_REFS.has(tagName)) return

		const pairs = UUID_REFERENCE_PAIRS[tagName as keyof typeof UUID_REFERENCE_PAIRS]
		// both groups of an element naming its target by one of them: reported, each group still read as written
		const bothGroups = exclusiveGroupsHeld({ record, pairs })
		if (bothGroups) {
			heldBoth.push({ record, attributes: bothGroups, stray: strayLNodeUuidOf({ record }) })
		}
		for (const pair of pairs) {
			collectReference({ record, ancestry, pair })
		}
	}

	function collectReference(params: {
		record: AnyRawRecord
		ancestry: readonly AnyRawRecord[]
		pair: ReferencePair
	}): void {
		const { record, ancestry, pair } = params
		const pathValue = readAttribute({ record, name: pair.attribute.path, defaults: 'none' })
		const uuidValue = readAttribute({
			record,
			name: pair.attribute.uuid,
			defaults: 'none',
			fullObject: true,
		})?.value
		const localAncestry =
			LOCAL_NAME_RESOLUTIONS.has(pair.resolution) || isFunctionScoped(pair)
				? [...ancestry]
				: undefined

		// A uuid without its path: the path is written once every target is stored. An XPath
		// selector (`unsupported`) is never rebuilt as a name path.
		if (!pathValue) {
			if (uuidValue && pair.resolution !== RESOLUTION_TYPE.unsupported) {
				pendingPathFills.push({
					recordId: record.id,
					elementTag: record.tagName,
					pair,
					uuidValue,
					referenceAttributes: record.attributes,
					ancestry:
						pair.resolution === RESOLUTION_TYPE.behaviorDescription ||
						pair.resolution === RESOLUTION_TYPE.iedAddress ||
						isFunctionScoped(pair)
							? localAncestry
							: undefined,
				})
			}
			return
		}

		if (pair.resolution === RESOLUTION_TYPE.unsupported) {
			if (!uuidValue) {
				xpathDiagnostics.push(
					unsupportedXPathDiagnostic({
						ref: { tagName: record.tagName, id: record.id, attribute: pair.attribute.path },
						meta: { uuidAttribute: pair.attribute.uuid, pathValue },
					}),
				)
			}
			return
		}

		pendingResolutions.push({
			recordId: record.id,
			elementTag: record.tagName,
			pair,
			pathValue,
			referenceAttributes: record.attributes,
			ancestry: localAncestry,
			uuidValue,
			alwaysStandardize:
				(pair.resolution === RESOLUTION_TYPE.behaviorDescription &&
					pair.target.every((target) => SIGNAL_TAG_NAMES.has(target))) ||
				pair.resolution === RESOLUTION_TYPE.ancestorName ||
				isFunctionScoped(pair) ||
				options.standardize?.has(record.id) === true,
		})
	}

	/**
	 * Every step told through `context` as it runs (`SCL_IMPORT_STEPS`), the long ones with their count once per
	 * progress interval, the abort checked between them. Given no context, nothing is told.
	 */
	async function afterImport(
		context?: AfterImportContext,
	): Promise<AfterImportResult<SclImportDiagnostic>> {
		const progress = createImportStepProgress({ context })
		const updates: RecordPatch[] = []
		const diagnostics: SclImportDiagnostic[] = [...xpathDiagnostics]

		const specNaming = await progress.run({
			step: 'spec-naming',
			total: specNamingImport.count(),
			run: specNamingImport.resolve,
		})
		const specNamings = specNaming.namings
		const pathIndex = createImportPathIndexBuilder({ targets, specNamings })
		await progress.each({
			step: 'path-index',
			items: pathIndex.units(),
			total: pathIndex.total,
			visit: pathIndex.build,
		})
		const { index } = pathIndex
		const fills = judgeBothGroups({ heldBoth, index, targets, pendingPathFills, diagnostics })
		const dataTypes = await progress.run({ step: 'data-types', run: dataTypeIndex.build })

		function keep(outcome: { update?: RecordPatch; diagnostics: SclImportDiagnostic[] }): void {
			if (outcome.update) updates.push(outcome.update)
			diagnostics.push(...outcome.diagnostics)
		}

		await progress.each({
			step: 'path-fills',
			items: fills,
			total: fills.length,
			visit: function fillOne(fill) {
				keep(fillPath({ fill, index, specNamings }))
			},
		})
		await progress.each({
			step: 'references',
			items: pendingResolutions,
			total: pendingResolutions.length,
			visit: function resolveOne(pending) {
				keep(resolvePending({ pending, index, specNamings, dataTypes }))
			},
		})
		await progress.each({
			step: 'own-paths',
			items: ownPathElements,
			total: ownPathElements.length,
			visit: function writeOwnPath(element) {
				keep(ownPathAttributesOf({ element, specNamings }))
			},
		})

		const mappedData = await mappedDataImport.resolve({ pathIndex: index.byPath, progress })
		appendAll({ into: updates, items: mappedData.updates })
		appendAll({ into: diagnostics, items: mappedData.diagnostics })
		appendAll({ into: updates, items: specNaming.updates })
		appendAll({ into: diagnostics, items: specNaming.diagnostics })
		const tupleReferences = await progress.run({
			step: 'tuple-references',
			total: tupleReferenceImport.count(),
			run: tupleReferenceImport.resolve,
		})
		appendAll({ into: updates, items: tupleReferences.updates })
		appendAll({ into: diagnostics, items: tupleReferences.diagnostics })

		return { creates: specNaming.creates, updates, diagnostics }
	}

	return { beforeImportRecord, afterImport }
}

/**
 * Append every item of `items` to `into`, one push each: a spread (`push(...items)`) passes each item as an argument,
 * and a file large enough (hundreds of thousands of writes) overflows the call stack.
 */
function appendAll<Item>(params: { into: Item[]; items: readonly Item[] }): void {
	const { into, items } = params
	for (const item of items) into.push(item)
}

/** The path fills left to run: those of a uuid attribute whose path the import leaves unwritten taken out. */
function fillsLeft(params: {
	fills: readonly PendingPathFill[]
	unwritten: ReadonlyMap<string, readonly string[]>
}): PendingPathFill[] {
	const { fills, unwritten } = params
	return fills.filter((fill) => !unwritten.get(fill.recordId)?.includes(fill.pair.attribute.uuid))
}

/**
 * What the import says of each element holding both its reference groups, in the order it read them: a behaviour
 * variable whose data group is only an `lnodeUuid` repeating the LNode that holds its input or output
 * (`strayLNodeUuidOf`, that LNode read from the file's path index) is reported `redundant-lnode-uuid`, the path of
 * that data group left unwritten (its fill taken out of the path fills it answers); every other
 * one `exclusive-reference-groups`, each appended to `diagnostics`. Each is kept as read; the commit drops a repeated
 * `lnodeUuid` when it writes one.
 */
function judgeBothGroups(params: {
	heldBoth: readonly ExclusiveGroupsHeld[]
	index: ImportPathIndex
	targets: readonly CollectedTarget[]
	/** The path fills the import collected. */
	pendingPathFills: readonly PendingPathFill[]
	/** The diagnostics of the file, each appended in turn. */
	diagnostics: SclImportDiagnostic[]
}): PendingPathFill[] {
	const { heldBoth, index, targets, pendingPathFills, diagnostics } = params
	const unwritten = new Map<string, string[]>()
	if (heldBoth.length === 0) return [...pendingPathFills]
	const uuidOfRecord = new Map(targets.map(({ record, uuid }) => [record.id, uuid]))
	const judged = heldBoth.map(function judgedOne({
		record,
		attributes,
		stray,
	}): SclImportDiagnostic {
		const found = stray ? index.targetsByUuid.get(stray.targetUuid) : undefined
		// the element the kept reference names, of a tag it may name, as the commit looks it up
		const target =
			found && (stray?.kept.target as readonly string[] | undefined)?.includes(found.tagName)
				? found
				: undefined
		const segments = target?.path.segments ?? []
		const at = segments.findLastIndex((segment) => segment.ref.tagName === 'LNode')
		const lnode = segments[at]
		// a dataName held beside it must name that LNode too
		const lnodeSegments = segments.slice(0, at + 1).map(({ segment }) => segment)
		const dataNamed = !stray?.dataName || namesLNode({ dataName: stray.dataName, lnodeSegments })
		if (stray && lnode && dataNamed && uuidOfRecord.get(lnode.ref.id ?? '') === stray.lnodeUuid) {
			unwritten.set(record.id, stray.removed)
			return redundantLNodeUuidDiagnostic({
				ref: { tagName: record.tagName, id: record.id },
				meta: { lnodeUuid: stray.lnodeUuid, kept: stray.kept.attribute.uuid },
			})
		}
		return exclusiveReferenceGroupsDiagnostic({
			ref: { tagName: record.tagName, id: record.id },
			meta: { attributes },
		})
	})
	appendAll({ into: diagnostics, items: judged })
	return fillsLeft({ fills: pendingPathFills, unwritten })
}

/**
 * A reference stored with its uuid only gets the path of the target the uuid names, composed like
 * the record hooks compose it, and the attributes it writes from that path. A uuid naming no
 * element of the file is left alone.
 */
function fillPath(params: {
	fill: PendingPathFill
	index: ImportPathIndex
	specNamings: ReadonlyMap<string, AnyRawRecord>
}): { update?: RecordPatch; diagnostics: SclImportDiagnostic[] } {
	const { fill, index, specNamings } = params
	const target = index.targetsByUuid.get(fill.uuidValue)
	const unwritten = {
		recordId: fill.recordId,
		elementTag: fill.elementTag,
		pair: fill.pair,
		uuidValue: fill.uuidValue,
	}
	// a uuid of the file naming an element no path names (an input with no address of its own) is no unknown uuid
	if (!target) {
		const reason = index.unnamedUuids.has(unwritten.uuidValue) ? 'wrong-target' : 'uuid-unresolved'
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason })] }
	}
	if (!(fill.pair.target as readonly string[]).includes(target.tagName))
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason: 'wrong-target' })] }
	const behaviorContext = fill.ancestry
		? behaviorContextFromAncestry({ ancestry: fill.ancestry, specNamings })
		: undefined
	const path = composeReferencePath({
		pair: fill.pair,
		referenceAttributes: fill.referenceAttributes,
		targetPath: target.path,
		behaviorContext,
		referrerContext: referrerContextFromAncestry({ pair: fill.pair, ancestry: fill.ancestry }),
		functionBase: functionBaseSegmentsOf({ pair: fill.pair, ancestry: fill.ancestry, index }),
	})
	if (!path) {
		const reason = unwrittenPathReason({
			pair: fill.pair,
			targetPath: target.path,
			behaviorContext,
		})
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason })] }
	}
	const changes = derivedChangesOf({
		tagName: fill.elementTag,
		pair: fill.pair,
		targetPath: target.path,
		referenceAttributes: fill.referenceAttributes,
	})
	return {
		update: patchFrom({
			recordId: fill.recordId,
			attributes: [{ name: fill.pair.attribute.path, value: path }, ...changes.attributes],
			removeAttributes: changes.removeAttributes,
		}),
		diagnostics: incoherentPathNamesDiagnostics({
			recordId: fill.recordId,
			elementTag: fill.elementTag,
			changes,
		}),
	}
}

/**
 * What the import says of a reference holding a uuid whose path it cannot write from the element that uuid names:
 * on its path attribute, with the uuid, why, and the path it holds when it holds one (kept as read).
 */
function unwrittenPathDiagnosticOf(params: {
	recordId: string
	elementTag: string
	pair: ReferencePair
	uuidValue: string
	reason: UnwrittenReferencePathReason
	pathValue?: string
}): UnwrittenReferencePathDiagnostic {
	const { recordId, elementTag, pair, uuidValue, reason, pathValue } = params
	return unwrittenReferencePathDiagnostic({
		ref: { tagName: elementTag, id: recordId, attribute: pair.attribute.path },
		meta: {
			uuidAttribute: pair.attribute.uuid,
			uuidValue,
			reason,
			...(pathValue ? { pathValue } : {}),
		},
	})
}

/**
 * The attributes an element writes from its own path (a connectivity node's `pathName`), where
 * they differ from what the file gives: its position wins.
 */
function ownPathAttributesOf(params: {
	element: CollectedElement
	specNamings: ReadonlyMap<string, AnyRawRecord>
}): { update?: RecordPatch; diagnostics: SclImportDiagnostic[] } {
	const { element, specNamings } = params
	const { record, ancestry } = element
	const derived = derivedAttributesFollowing({ tagName: record.tagName, follows: 'self' })
	const ownPath = buildPathFromAncestry({ record, ancestry, specNamings })
	if (!derived || !ownPath) return { diagnostics: [] }

	const changes = attributeChangesOf({
		values: composeDerivedAttributes({ derived, sourcePath: ownPath }),
		current: record.attributes,
	})
	return {
		update: patchFrom({ recordId: record.id, ...changes }),
		diagnostics: incoherentPathNamesDiagnostics({
			recordId: record.id,
			elementTag: record.tagName,
			changes,
		}),
	}
}

/**
 * A reference written with a path: parsed now that every LNode's naming is known, looked up, and
 * given the uuid it names. Its path is written again in the standard form when it resolved through
 * a former path, or always for the names that must be (`alwaysStandardize`). Beside its uuid, a
 * reference naming that same element has a former path, or a name that must be standard (a data path
 * aside), written again; one naming another element, or none, is written from its uuid (a name
 * outside the scope it is read in included). Either way, the attributes it writes from the target's
 * path (a terminal's level names) are made to agree with that path.
 */
function resolvePending(params: {
	pending: PendingResolution
	index: ImportPathIndex
	specNamings: ReadonlyMap<string, AnyRawRecord>
	dataTypes: DataTypes
}): { update?: RecordPatch; diagnostics: SclImportDiagnostic[] } {
	const { pending, index, specNamings, dataTypes } = params
	const scoped = isFunctionScoped(pending.pair)
	// a FunctionRef naming nothing gives no base: the path is then read as written, the absolute form
	const functionPath = scoped
		? functionRefTargetPathOf({ ancestry: pending.ancestry, index })
		: undefined
	const parsed = parseReferencePath({
		resolution: pending.pair.resolution,
		pathAttribute: pending.pair.attribute.path,
		pathValue: pending.pathValue,
		ancestry: pending.ancestry,
		specNamings,
		functionBase: functionPath?.path,
		formerFunctionBase: functionPath ? (functionBaseOf(functionPath) ?? undefined) : undefined,
		nameScope: nameScopeOf(pending.pair),
	})
	// a name read in a scope the reference is not in (a variant reference outside an Application):
	// the name cannot be read, its uuid still names its target
	if (!parsed && pending.uuidValue && pending.pair.resolution === RESOLUTION_TYPE.scopedName) {
		return resolveWithUuid({
			pending,
			uuid: pending.uuidValue,
			index,
			specNamings,
			pathUuid: undefined,
			formerForm: false,
			qualifier: undefined,
			dataTypes,
		})
	}
	if (!parsed) return { diagnostics: [] }

	const triedKeys = [parsed.lookupKey, ...(parsed.fallbackLookupKeys ?? [])]
	// the first key the file holds: a path several targets hold names none of them
	const heldKey = triedKeys.find((key) => index.byPath.has(key) || index.shared.has(key))
	const sharedKey = heldKey !== undefined && index.shared.has(heldKey) ? heldKey : undefined
	const matchedKey = sharedKey === undefined ? heldKey : undefined
	const resolvedUuid = matchedKey ? index.byPath.get(matchedKey) : undefined
	// A path in a form an earlier version wrote: a former name, an absolute signal role path, or the
	// full path of a target named in its scope.
	const formerForm =
		matchedKey !== undefined &&
		(index.legacyKeys.has(matchedKey) ||
			((scoped || pending.pair.resolution === RESOLUTION_TYPE.scopedName) &&
				matchedKey !== parsed.lookupKey))

	if (pending.uuidValue) {
		return resolveWithUuid({
			pending,
			uuid: pending.uuidValue,
			index,
			specNamings,
			pathUuid: resolvedUuid,
			formerForm,
			qualifier: parsed.qualifier,
			dataTypes,
		})
	}

	if (sharedKey !== undefined || !resolvedUuid || !matchedKey) {
		return { diagnostics: unresolvedDiagnosticsOf({ pending, sharedKey, triedKeys }) }
	}

	const lnType = index.targetsByUuid.get(resolvedUuid)?.lnType
	const dataNames = dataNamesOfPath({ pending, qualifier: parsed.qualifier, lnType, dataTypes })
	if (dataNames === undefined) {
		return { diagnostics: [notSplitDiagnosticOf({ pending, qualifier: parsed.qualifier, lnType })] }
	}

	const rewrite = pending.alwaysStandardize || formerForm
	// the standard path written with the data names the path gives, when the reference held none
	const withDataNames = withAttributes({ pending, attributes: dataNames })
	return patchOf({
		pending,
		index,
		uuid: resolvedUuid,
		attributes: [
			{ name: pending.pair.attribute.uuid, value: resolvedUuid },
			...(rewrite
				? (standardPathOf({ pending: withDataNames, index, uuid: resolvedUuid, specNamings }) ?? [])
				: []),
			...dataNames,
		],
	})
}

/**
 * What the import says of a reference whose path resolves to no element: that it names several (a path several targets
 * hold, `sharedKey`), or none (unless it names a grounded node, which no reference names).
 */
function unresolvedDiagnosticsOf(params: {
	pending: PendingResolution
	sharedKey: string | undefined
	triedKeys: string[]
}): SclImportDiagnostic[] {
	const { pending, sharedKey, triedKeys } = params
	const ref = referenceRefOf(pending)
	const uuidAttribute = pending.pair.attribute.uuid
	if (sharedKey !== undefined) {
		return [
			ambiguousReferenceDiagnostic({
				ref,
				meta: { uuidAttribute, pathValue: pending.pathValue, sharedKey },
			}),
		]
	}
	const targets = pending.pair.target as readonly string[]
	if (namesGroundedNode({ targets, path: pending.pathValue })) return []
	return [
		unresolvedReferenceDiagnostic({
			ref,
			meta: { uuidAttribute, pathValue: pending.pathValue, triedKeys },
		}),
	]
}

/**
 * The data names a reference written with the path of an LNode (`.PhV.phsA.cVal.mag.f` after it)
 * gets beside the uuid written from that path: the data object and the data attribute, split
 * against the data model of the logical node type of the LNode the path names. An empty name counts
 * as absent. Nothing is written when the data object is already there; a data attribute name there
 * without it is kept, the data object written when the split agrees with it. `undefined` when the
 * registry requires the data object beside the uuid and it can be neither found nor split exactly:
 * the uuid is then not written.
 */
function dataNamesOfPath(params: {
	pending: PendingResolution
	qualifier: string | undefined
	lnType: string | undefined
	dataTypes: DataTypes
}): { name: string; value: string }[] | undefined {
	const { pending, qualifier, lnType, dataTypes } = params
	const { doAttribute, daAttribute, doRequired } = dataCompanionsOf(pending.pair)
	if (!doAttribute) return []
	function held(name: string | undefined): string | undefined {
		return (
			pending.referenceAttributes.find((attribute) => attribute.name === name)?.value || undefined
		)
	}
	if (held(doAttribute)) return []

	const daHeld = held(daAttribute)
	const split =
		qualifier && lnType
			? splitDataPath({ qualifier, lnType, types: dataTypes, dataObjectOnly: !daAttribute })
			: undefined
	if (!split || (daHeld !== undefined && split.daName !== daHeld))
		return doRequired ? undefined : []
	return [
		{ name: doAttribute, value: split.doName },
		...(daHeld === undefined && split.daName !== undefined && daAttribute
			? [{ name: daAttribute, value: split.daName }]
			: []),
	]
}

/** A reference written with a path, and its path attribute: what a diagnostic about it points at. */
function referenceRefOf(pending: PendingResolution): DiagnosticAttributeRef {
	return {
		tagName: pending.elementTag,
		id: pending.recordId,
		attribute: pending.pair.attribute.path,
	}
}

/**
 * A reference the file gives both a path and a uuid. When the path names the element the uuid
 * names, the data names the path carries after an LNode are written beside the uuid when the
 * reference held none (left as read, and reported, when the data model of the file does not split
 * them), and only a former path, or a name that must be written in the standard form, is written
 * again (a data path keeps the qualifier it is written with). When it names another element, or
 * none, the uuid wins: the path is written from the element the uuid names and the data names the
 * reference holds (never the data the path named on another element), and the disagreement is
 * reported with the elements involved. A uuid naming no element of the file (an element of another
 * file) is kept as read. `pathUuid` is the uuid of the element the path names, when the file holds
 * one; `qualifier` the data the path names after it.
 */
function resolveWithUuid(params: {
	pending: PendingResolution
	uuid: string
	index: ImportPathIndex
	specNamings: ReadonlyMap<string, AnyRawRecord>
	pathUuid: string | undefined
	formerForm: boolean
	qualifier: string | undefined
	dataTypes: DataTypes
}): { update?: RecordPatch; diagnostics: SclImportDiagnostic[] } {
	const { pending, uuid, index, specNamings, pathUuid, formerForm, qualifier, dataTypes } = params
	if (pathUuid === uuid) {
		const lnType = index.targetsByUuid.get(uuid)?.lnType
		const dataNames = dataNamesOfPath({ pending, qualifier, lnType, dataTypes })
		if (dataNames === undefined) {
			return { diagnostics: [notSplitDiagnosticOf({ pending, qualifier, lnType })] }
		}
		const standardName =
			pending.alwaysStandardize && pending.pair.resolution !== RESOLUTION_TYPE.lnode
		const rewrite = formerForm || standardName
		const standard = rewrite
			? (standardPathOf({
					pending: withAttributes({ pending, attributes: dataNames }),
					index,
					uuid,
					specNamings,
				}) ?? [])
			: []
		return patchOf({ pending, index, uuid, attributes: [...standard, ...dataNames] })
	}

	const target = index.targetsByUuid.get(uuid)
	const unwritten = {
		recordId: pending.recordId,
		elementTag: pending.elementTag,
		pair: pending.pair,
		uuidValue: uuid,
		pathValue: pending.pathValue,
	}
	// a uuid of the file naming an element no path names (an input with no address of its own) is no unknown uuid
	if (!target) {
		const reason = index.unnamedUuids.has(unwritten.uuidValue) ? 'wrong-target' : 'uuid-unresolved'
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason })] }
	}
	if (!(pending.pair.target as readonly string[]).includes(target.tagName))
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason: 'wrong-target' })] }
	// a path that cannot be written from the element the uuid names (outside the context a local
	// name is read in) is kept as read; the data the path named belongs to another element
	const standard = standardPathOf({ pending: withoutPath({ pending }), index, uuid, specNamings })
	if (standard === null) {
		const reason = unwrittenPathReason({
			pair: pending.pair,
			targetPath: target.path,
			behaviorContext: pending.ancestry
				? behaviorContextFromAncestry({ ancestry: pending.ancestry, specNamings })
				: undefined,
		})
		return { diagnostics: [unwrittenPathDiagnosticOf({ ...unwritten, reason })] }
	}
	if (standard.length === 0) return { diagnostics: [] }
	const outcome = patchOf({ pending, index, uuid, attributes: standard })
	const pathTarget = pathUuid ? index.targetsByUuid.get(pathUuid) : undefined
	return {
		update: outcome.update,
		diagnostics: [
			incoherentReferenceDiagnostic({
				ref: referenceRefOf(pending),
				meta: {
					uuidAttribute: pending.pair.attribute.uuid,
					pathValue: pending.pathValue,
					uuidValue: uuid,
				},
				related: incoherentReferenceRelated({
					uuidTarget: { tagName: target.tagName, id: target.recordId },
					pathTarget: pathTarget && { tagName: pathTarget.tagName, id: pathTarget.recordId },
				}),
			}),
		],
	}
}

/** What the import says of a reference whose data path the data model of the file does not split. */
function notSplitDiagnosticOf(params: {
	pending: PendingResolution
	qualifier: string | undefined
	lnType: string | undefined
}): DataPathNotSplitDiagnostic {
	const { pending, qualifier, lnType } = params
	return dataPathNotSplitDiagnostic({
		ref: referenceRefOf(pending),
		meta: {
			pathValue: pending.pathValue,
			...(qualifier && !lnType ? { untyped: true as const } : {}),
		},
	})
}

/** The reference as it would read with `attributes` written over the ones it holds. */
function withAttributes(params: {
	pending: PendingResolution
	attributes: readonly { name: string; value: string }[]
}): PendingResolution {
	const { pending, attributes } = params
	return {
		...pending,
		referenceAttributes: [
			...pending.referenceAttributes.filter(
				(attribute) => !attributes.some((written) => written.name === attribute.name),
			),
			...attributes,
		],
	}
}

/** The reference as it would read without its path: what it names is then given by its uuid and its data names only. */
function withoutPath(params: { pending: PendingResolution }): PendingResolution {
	const { pending } = params
	return {
		...pending,
		referenceAttributes: pending.referenceAttributes.filter(
			(attribute) => attribute.name !== pending.pair.attribute.path,
		),
	}
}

/**
 * The patch of a reference resolved to the element `uuid` names: `attributes`, then the attributes
 * the reference writes from that element's path where they differ from what it holds.
 */
function patchOf(params: {
	pending: PendingResolution
	index: ImportPathIndex
	uuid: string
	attributes: readonly { name: string; value: string }[]
}): { update?: RecordPatch; diagnostics: SclImportDiagnostic[] } {
	const { pending, index, uuid } = params
	const target = index.targetsByUuid.get(uuid)
	const changes = target
		? derivedChangesOf({
				tagName: pending.elementTag,
				pair: pending.pair,
				targetPath: target.path,
				referenceAttributes: pending.referenceAttributes,
			})
		: undefined
	const diagnostics = changes
		? incoherentPathNamesDiagnostics({
				recordId: pending.recordId,
				elementTag: pending.elementTag,
				changes,
			})
		: []
	const update = patchFrom({
		recordId: pending.recordId,
		attributes: [...params.attributes, ...(changes?.attributes ?? [])],
		removeAttributes: changes?.removeAttributes ?? [],
	})
	return { update, diagnostics }
}

/** A patch setting `attributes` and removing `removeAttributes`, or none when both are empty. */
function patchFrom(params: {
	recordId: string
	attributes: readonly { name: string; value: string }[]
	removeAttributes: readonly string[]
}): RecordPatch | undefined {
	const { recordId, attributes, removeAttributes } = params
	if (attributes.length === 0 && removeAttributes.length === 0) return undefined
	return {
		recordId,
		attributes: [...attributes],
		...(removeAttributes.length > 0 ? { removeAttributes } : {}),
	}
}

/**
 * The attributes a reference writes from its target's path (see `DERIVED_REFERENCE_ATTRIBUTES`),
 * where they differ from what it holds: the values to set, and the attributes to remove.
 */
function derivedChangesOf(params: {
	tagName: string
	pair: ReferencePair
	targetPath: ElementPath
	referenceAttributes: readonly { name: string; value: string }[]
}): AttributeChanges {
	const { tagName, pair, targetPath, referenceAttributes } = params
	const derived = derivedAttributesFollowing({ tagName, follows: pair.attribute.path })
	if (!derived) return { attributes: [], removeAttributes: [], incoherent: [] }
	return attributeChangesOf({
		values: composeDerivedAttributes({ derived, sourcePath: targetPath }),
		current: referenceAttributes,
	})
}

/**
 * The values that differ from `current`: those to set, and the attributes to remove. A value the
 * file gave (not empty) that differs is listed as incoherent too.
 */
function attributeChangesOf(params: {
	values: readonly DerivedAttributeValue[]
	current: readonly { name: string; value: string }[]
}): AttributeChanges {
	const { values, current } = params
	const changes: AttributeChanges = { attributes: [], removeAttributes: [], incoherent: [] }
	for (const { name, value } of values) {
		const held = current.find((attribute) => attribute.name === name)?.value
		if (held === value) continue
		if (value === undefined) changes.removeAttributes.push(name)
		else changes.attributes.push({ name, value })
		if (held) changes.incoherent.push({ name, value: held, expected: value })
	}
	return changes
}

/** The diagnostic for attributes written from a path that the file gave other values. */
function incoherentPathNamesDiagnostics(params: {
	recordId: string
	elementTag: string
	changes: AttributeChanges
}): SclImportDiagnostic[] {
	const { recordId, elementTag, changes } = params
	if (changes.incoherent.length === 0) return []
	return [
		incoherentPathNamesDiagnostic({
			ref: { tagName: elementTag, id: recordId },
			meta: { attributes: changes.incoherent },
		}),
	]
}

/** The standard path of a resolved reference, when the file wrote another. */
function standardPathOf(params: {
	pending: PendingResolution
	index: ImportPathIndex
	uuid: string
	specNamings: ReadonlyMap<string, AnyRawRecord>
}): { name: string; value: string }[] | null {
	const { pending, index, uuid, specNamings } = params
	const target = index.targetsByUuid.get(uuid)
	if (!target) return null
	const path = composeReferencePath({
		pair: pending.pair,
		referenceAttributes: pending.referenceAttributes,
		targetPath: target.path,
		behaviorContext: pending.ancestry
			? behaviorContextFromAncestry({ ancestry: pending.ancestry, specNamings })
			: undefined,
		referrerContext: referrerContextFromAncestry({
			pair: pending.pair,
			ancestry: pending.ancestry,
		}),
		functionBase: functionBaseSegmentsOf({ pair: pending.pair, ancestry: pending.ancestry, index }),
	})
	if (!path) return null
	if (path === pending.pathValue) return []
	return [{ name: pending.pair.attribute.path, value: path }]
}

/**
 * The path segments of the parent of the nearest BehaviorDescription in `ancestry` (the
 * BehaviorDescription left out), as the record hooks read them through a query.
 */
function behaviorContextFromAncestry(params: {
	ancestry: readonly AnyRawRecord[]
	specNamings: ReadonlyMap<string, AnyRawRecord>
}): PathSegmentWithRef[] | undefined {
	const { ancestry, specNamings } = params
	const index = ancestry.findLastIndex((ancestor) => ancestor.tagName === 'BehaviorDescription')
	if (index === -1) return undefined
	const behaviorPath = buildPathFromAncestry({
		record: ancestry[index],
		ancestry: ancestry.slice(0, index),
		specNamings,
	})
	return behaviorPath?.segments.slice(0, -1)
}

/**
 * Where the LNode holding an `ied-address` reference is mapped, as the record hooks read it through
 * a query: the nearest LNode of `ancestry`. `undefined` for any other reference.
 */
function referrerContextFromAncestry(params: {
	pair: ReferencePair
	ancestry: readonly AnyRawRecord[] | undefined
}): ReferrerContext | undefined {
	const { pair, ancestry } = params
	if (pair.resolution !== RESOLUTION_TYPE.iedAddress) return undefined
	const lnode = ancestry?.findLast((ancestor) => ancestor.tagName === 'LNode')
	return lnode
		? { mappedLnPath: buildMappedLNodePath(readAttributes({ record: lnode, defaults: 'none' })) }
		: undefined
}

/**
 * The path of the function a signal role's reference starts below: the one its `FunctionRef` names, by
 * uuid, else, when the uuid is absent or names no function of the file, by path: the order and the
 * kinds the query reads it in (only the tags the FunctionRef's pair targets count). `undefined` when
 * it has no FunctionRef or the FunctionRef names no function of the file.
 */
function functionRefTargetPathOf(params: {
	ancestry: readonly AnyRawRecord[] | undefined
	index: ImportPathIndex
}): ElementPath | undefined {
	const { ancestry, index } = params
	const functionRef = ancestry?.findLast((ancestor) => ancestor.tagName === 'FunctionRef')
	if (!functionRef) return undefined
	const [functionPair] = UUID_REFERENCE_PAIRS.FunctionRef
	const functionTags: readonly string[] = functionPair.target
	function functionPathOfUuid(uuid: string | undefined): ElementPath | undefined {
		const target = uuid ? index.targetsByUuid.get(uuid) : undefined
		return target && functionTags.includes(target.tagName) ? target.path : undefined
	}

	const uuid = readAttribute({
		record: functionRef,
		name: functionPair.attribute.uuid,
		defaults: 'none',
		fullObject: true,
	})?.value
	const byUuid = functionPathOfUuid(uuid)
	if (byUuid) return byUuid
	const functionPath = readAttribute({ record: functionRef, name: functionPair.attribute.path })
	return functionPathOfUuid(functionPath ? index.byPath.get(functionPath) : undefined)
}

/**
 * The path segments of the function a function-scoped pair's path starts below, as the record hooks
 * read them through a query. `undefined` for any other reference.
 */
function functionBaseSegmentsOf(params: {
	pair: ReferencePair
	ancestry: readonly AnyRawRecord[] | undefined
	index: ImportPathIndex
}): PathSegmentWithRef[] | undefined {
	const { pair, ancestry, index } = params
	if (!isFunctionScoped(pair)) return undefined
	return functionRefTargetPathOf({ ancestry, index })?.segments
}
