import {
	CID_ONLY_OPTIONS,
	CID_PROCESS_OPTIONS,
	CLIENT_REFS,
	ICD_OMITTED_LISTS,
	ICD_PROCESS_OPTIONS,
	ICD_PROJECT_ATTRIBUTES,
	ICD_REFUSED_OPTIONS,
	INTERACTING_IEDS,
	NO_SENDERS,
	REAL_IED_EXPORT_FILES,
} from './ied.constants'
import { readProcessTopLevels } from './process-top-levels'
import { readIedSourceFileType } from './read-ied-source-file-type'
import { refuseTargetNotEmpty } from './refuse-ied-export'
import { nameProcessIcd, writeProcessIcdIdentity } from './template-identity'

import { throwDialecteError } from '@dialecte/core'

import { TEMPLATE_NAME } from '@/v2019C1/constants'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { readProcessSection } from '@/v2019C1/extensions/dataflow/query/process-section'
import { startFile } from '@/v2019C1/extensions/history/transaction/start-file'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { withProgressPhases } from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases'
import { IED_EXTRACT_PROGRESS_PHASES } from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases.constants'
import { readIedExportRefusals } from '@/v2019C1/extensions/lifecycle/extract/query/read-ied-export-refusals'
import { readProjectHeaderId } from '@/v2019C1/extensions/lifecycle/extract/query/read-project-header-id'
import { readSelectedIedName } from '@/v2019C1/extensions/lifecycle/extract/query/read-selected-ied-name'
import { readSupervisionTypeDefaults } from '@/v2019C1/extensions/lifecycle/extract/query/read-supervision-type-defaults'
import { applyRecordEdits } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-record-edits'
import { cloneIedProcess } from '@/v2019C1/extensions/lifecycle/layers/ied/clone-ied-process'
import { followCarriedNames } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names'
import { indexProcessSection } from '@/v2019C1/extensions/lifecycle/layers/ied/index-process-section'
import { planIedProcess } from '@/v2019C1/extensions/lifecycle/layers/ied/plan-ied-process'
import { readCarriedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/read-carried-communication'
import { readIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'
import { readIedProcessSource } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-process-source'
import { selectProcessLNodes } from '@/v2019C1/extensions/lifecycle/layers/ied/select-process-lnodes'
import { selectRealIedContent } from '@/v2019C1/extensions/lifecycle/layers/ied/select-real-ied-content'
import {
	planClosure,
	planSenderSeeds,
	readClosureModel,
} from '@/v2019C1/extensions/lifecycle/layers/reference-closure/closure'
import {
	CID_REFERENCE_POLICIES,
	ICD_REFERENCE_POLICY,
	IID_REFERENCE_POLICY,
} from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.constants'
import { readLinkedSections } from '@/v2019C1/extensions/lifecycle/linked-sections/read'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction/deep'
import { isNativeRecord } from '@/v2019C1/extensions/reference/query/find/is-native-record'
import { resolveMappedLNodes } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction/write-provenance'
import { readAttribute } from '@/v2019C1/helpers'

import type { ExtractWarning } from './extract.types'
import type {
	CidExtractParams,
	CidSender,
	CidSenders,
	IedExtractResult,
	IidExtractParams,
	RealIedExport,
	RealIedExtractParams,
} from './ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	EnterPhase,
	IedExtractProgressPhaseKey,
} from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases.types'
import type { IedProcessPlan } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-process.types'
import type { ReferencePolicy } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type * as Core from '@dialecte/core'

/**
 * Export one real IED into a CID, an IID or an ICD: the IED as the project holds it (its identifiers, values, control blocks, data
 * sets and the lists of files it came from), its own connections with their addresses, and the data types its logical nodes
 * use; the project recorded at the Header. A CID reduces the IED's bindings to what it does not hold and may hold the IEDs
 * sending to it; an IID holds the IED alone, keeps every binding and lists those to what it does not hold, and writes the
 * IED's owner as the project when the IED holds none. What the content selection reduces or keeps is listed in the
 * warnings. An ICD is the device type of the IED, a template of no project: the IED named `TEMPLATE` with uuids of its own and
 * none of the project's lists, owner or right, every binding cut, receivers, clients, associations and key distribution entries
 * left out, its connections without addresses, the substation part it implements always written with the project's identity and
 * its top level named `TEMPLATE`. Refused before any write: options not offered, a specification IED, for a CID an IED with no network address,
 * a target already holding an IED or a process part, and a revision start.
 */
export async function extractRealIed(
	tx: Core.Transaction<Config>,
	params: RealIedExtractParams,
): Promise<IedExtractResult> {
	return await withProgressPhases(tx, {
		phases: IED_EXTRACT_PROGRESS_PHASES,
		run: async function extractInPhases(enter) {
			return await extractRealIedInPhases(tx, { params, enter })
		},
	})
}

/** The same steps, each entering its progress phase as it starts. */
async function extractRealIedInPhases(
	tx: Core.Transaction<Config>,
	context: { params: RealIedExtractParams; enter: EnterPhase<IedExtractProgressPhaseKey> },
): Promise<IedExtractResult> {
	const { params, enter } = context
	enter('check')
	const iedName = await refuseRealIedExport(tx, params)
	enter('read')
	const read = await readRealIedExport(tx, { params, iedName })
	enter('write')
	await writeRealIedExport(tx, { params, iedName, read })
	return {
		warnings: read.selection.warnings,
		fileName: `${iedName}${REAL_IED_EXPORT_FILES[params.fileType].extension}`,
		senders: read.senders.map(({ ied, name, controlBlocks, logicalNodes }) => ({
			ied,
			name,
			controlBlocks,
			logicalNodes,
		})),
	}
}

/** Refuse before any write what the export does not write; the name of the selected IED otherwise. */
async function refuseRealIedExport(
	tx: Core.Transaction<Config>,
	params: RealIedExtractParams,
): Promise<string> {
	const { sourceQuery, provenanceQuery = sourceQuery, iedRef, fileType } = params
	if (params.fileType === 'CID') refuseCidOptions(params)
	else {
		refuseOptionsGiven({
			params,
			options: params.fileType === 'ICD' ? ICD_REFUSED_OPTIONS : CID_ONLY_OPTIONS,
		})
	}
	if (params.fileType !== 'ICD') refuseSubstationPartNotBoolean(params)
	const iedName = await readSelectedIedName(sourceQuery, { iedRef })
	const refusal = (
		await readIedExportRefusals(sourceQuery, {
			iedRef,
			iedName,
			fileTypes: [fileType],
			projectQuery: provenanceQuery,
		})
	)[fileType]
	if (refusal) {
		throwDialecteError(SCL_ERRORS[refusal.key], {
			ref: iedRef,
			meta: refusal.meta,
			detail: `extract.ied: no ${fileType} is written for this IED (${refusal.key})`,
		})
	}
	await refuseTargetNotEmpty(tx)
	return iedName
}

/** The options only a CID takes: which other IEDs it holds (required) and what it does with client references. */
function refuseCidOptions(params: CidExtractParams): void {
	refuseOptionNotOffered({
		option: 'interactingIeds',
		value: params.interactingIeds,
		offered: INTERACTING_IEDS,
	})
	if (params.clientRefs !== undefined) {
		refuseOptionNotOffered({ option: 'clientRefs', value: params.clientRefs, offered: CLIENT_REFS })
	}
}

/** `includeSubstation` of a CID or an IID: true or false, nothing else. */
function refuseSubstationPartNotBoolean(params: CidExtractParams | IidExtractParams): void {
	if (params.includeSubstation === undefined || typeof params.includeSubstation === 'boolean')
		return
	throwDialecteError(SCL_ERRORS.OPTION_NOT_AVAILABLE, {
		meta: { option: 'includeSubstation', value: String(params.includeSubstation) },
		detail: 'extract.ied: includeSubstation is true or false',
	})
}

/** An option the file does not take, given: refused, with the option and the value given, rather than ignored. */
function refuseOptionsGiven(args: {
	params: RealIedExtractParams
	options: readonly string[]
}): void {
	const { params, options } = args
	const given = options.find((option) => (params as Record<string, unknown>)[option] !== undefined)
	if (given === undefined) return
	refuseOptionNotOffered({
		option: given,
		value: (params as Record<string, unknown>)[given],
		offered: [],
	})
}

/** An option whose value is not one of those offered (none: the file type takes no such option): refused, with the option and the value given. */
function refuseOptionNotOffered(params: {
	option: string
	value: unknown
	offered: readonly string[]
}): void {
	const { option, value, offered } = params
	if (typeof value === 'string' && offered.includes(value)) return
	throwDialecteError(SCL_ERRORS.OPTION_NOT_AVAILABLE, {
		meta: { option, value: String(value) },
		detail:
			offered.length === 0
				? `extract.ied: ${option} is not an option of this file type`
				: `extract.ied: ${option} must be one of ${offered.join(', ')}`,
	})
}

/** Everything the export writes, read and decided before the first write. */
async function readRealIedExport(
	tx: Core.Transaction<Config>,
	params: { params: RealIedExtractParams; iedName: string },
): Promise<RealIedExport> {
	const { iedName } = params
	const { sourceQuery, provenanceQuery = sourceQuery, iedRef } = params.params
	const sourceFileType = await readIedSourceFileType(provenanceQuery)
	const senders = await readFileSenders(sourceQuery, { params: params.params })
	const selection = await selectRealIedContent(sourceQuery, {
		iedRef,
		destinationQuery: tx,
		policy: referencePolicyOf(params.params),
		senders: senders.roots,
	})
	const description = await readIedCommunication(sourceQuery, { iedRef, iedName })
	const typeDefaults =
		params.params.fileType === 'ICD'
			? await readSupervisionTypeDefaults(sourceQuery, { iedRef })
			: []
	const addresses = await readConnectionsWithoutAddress(sourceQuery, {
		fileType: params.params.fileType,
		iedRef,
		iedName,
	})
	const communicationLeaveOut = withSenderConnections({
		leaveOut: new Set([...description.leaveOut, ...addresses.leaveOut]),
		connections: senders.connections,
	})
	const processPart = await readProcessPart(sourceQuery, {
		params: params.params,
		iedLeaveOut: selection.leaveOut,
	})
	// an ICD records no project file its IED needs; the ones its writes stamp are deleted last
	const minimumScdFiles =
		params.params.fileType === 'ICD' ? [] : await readMinimumScdFiles(sourceQuery, { iedRef })
	const owner = await readWrittenOwner(sourceQuery, { params: params.params })
	const linked = await readLinkedSections(tx, {
		sourceQuery,
		description,
		removalBase: { kind: 'none' },
		// a file of its own holds nothing a shared element could be mapped onto
		landings: [],
	})
	return {
		sourceFileType,
		selection: {
			...selection,
			warnings: [
				...selection.warnings,
				...senders.unresolvedMembers.map((id): ExtractWarning => ({
					code: 'data-set-member-unresolved',
					source: { tagName: 'FCDA', id },
				})),
				...addresses.warnings,
				...typeDefaults,
				...processPart.warnings,
			],
		},
		description,
		linked,
		minimumScdFiles,
		owner,
		senders: senders.senders,
		communicationLeaveOut,
		process: processPart.process,
	}
}

/**
 * What an ICD leaves out of its IED's own connections: every `Address` (the connection's, its GSE's and SMV's), each listed;
 * nothing for another file type.
 */
async function readConnectionsWithoutAddress(
	query: Core.Query<Config>,
	params: {
		fileType: RealIedExtractParams['fileType']
		iedRef: Scl.Ref<'IED'>
		iedName: string
	},
): Promise<{ leaveOut: ReadonlySet<string>; warnings: readonly ExtractWarning[] }> {
	const { fileType, iedRef, iedName } = params
	if (fileType !== 'ICD') return { leaveOut: new Set(), warnings: [] }
	const carried = await readCarriedCommunication(query, {
		ieds: [{ ied: iedRef, name: iedName }],
		addresses: 'drop',
	})
	return { leaveOut: carried.leaveOut, warnings: carried.warnings }
}

/** What the file does with each reference to what it does not hold: a CID by its client references, an IID keeps them all, an ICD cuts them all. */
function referencePolicyOf(params: RealIedExtractParams): ReferencePolicy {
	if (params.fileType === 'CID') return CID_REFERENCE_POLICIES[params.clientRefs ?? 'keep']
	return params.fileType === 'ICD' ? ICD_REFERENCE_POLICY : IID_REFERENCE_POLICY
}

/** The IEDs sending to the IED a CID holds with `interactingIeds: 'publishers'`; none otherwise, an IID holding the IED alone. */
async function readFileSenders(
	query: Core.Query<Config>,
	params: { params: RealIedExtractParams },
): Promise<CidSenders> {
	const { iedRef } = params.params
	return params.params.fileType === 'CID' && params.params.interactingIeds === 'publishers'
		? await readSenders(query, { iedRef })
		: NO_SENDERS
}

/**
 * The substation part related to the IED, planned when asked (`includeSubstation`) and always for an ICD; else, for a file listing them, the LNodes
 * the IED implements, said in one warning.
 */
async function readProcessPart(
	query: Core.Query<Config>,
	params: { params: RealIedExtractParams; iedLeaveOut: ReadonlySet<string> },
): Promise<{ process: IedProcessPlan | undefined; warnings: ExtractWarning[] }> {
	const { iedRef, fileType } = params.params
	const includeSubstation = fileType === 'ICD' || params.params.includeSubstation
	const listed = REAL_IED_EXPORT_FILES[fileType].listsBoundLNodes
	if (includeSubstation) {
		const source = await readIedProcessSource(query, { iedRef })
		const process = planIedProcess({
			source,
			iedRef,
			iedLeaveOut: params.iedLeaveOut,
			options: fileType === 'ICD' ? ICD_PROCESS_OPTIONS : CID_PROCESS_OPTIONS,
		})
		return {
			process,
			warnings: [...process.warnings, ...readUnnamedTopLevels({ fileType, process })],
		}
	}
	if (!listed) return { process: undefined, warnings: [] }
	return { process: undefined, warnings: await readBoundLNodesWarnings(query, { iedRef }) }
}

/**
 * The top levels of an ICD's substation part when several sit side by side: an ICD carries one section whose highest level is
 * named for no project, so none is renamed and one warning names them; none when one level, or another file type.
 */
function readUnnamedTopLevels(params: {
	fileType: RealIedExtractParams['fileType']
	process: IedProcessPlan
}): ExtractWarning[] {
	const { fileType, process } = params
	if (fileType !== 'ICD') return []
	const levels = readProcessTopLevels({ roots: process.roots })
	return levels.length < 2 ? [] : [{ code: 'top-levels-not-named', levels }]
}

/**
 * The LNodes of the substation part the IED implements, the file not holding them: one warning naming them, none if none.
 * Reads the process section and what implements its LNodes, nothing of the IED's own content.
 */
async function readBoundLNodesWarnings(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'> },
): Promise<ExtractWarning[]> {
	const { iedRef } = params
	const section = await readProcessSection(query)
	const lnodes = [...section.lnodes.values()].map((lnode) => lnode.ref)
	const mapped = await resolveMappedLNodes(query, { lnodes })
	const { ids } = selectProcessLNodes({
		index: indexProcessSection(section),
		mapped,
		iedRef,
		iedLeaveOut: new Set(),
	})
	if (ids.size === 0) return []
	return [
		{
			code: 'bound-lnodes-not-carried',
			ied: { tagName: 'IED', id: iedRef.id },
			lnodes: [...ids].map((id) => ({ tagName: 'LNode' as const, id })),
		},
	]
}

/**
 * The owner the file writes on the IED: for a file whose IED goes back to the project, the Header id of the project it is
 * exported from when the IED holds no owner (left absent, it would read as the file's own Header id); nothing otherwise.
 */
async function readWrittenOwner(
	query: Core.Query<Config>,
	params: { params: RealIedExtractParams },
): Promise<string | undefined> {
	const { iedRef, fileType, sourceQuery, provenanceQuery = sourceQuery } = params.params
	if (!REAL_IED_EXPORT_FILES[fileType].ownerFromProject) return undefined
	const ied = await query.getRecord(iedRef)
	if (ied && readAttribute({ record: ied, name: 'owner', defaults: 'none' })) return undefined
	return await readProjectHeaderId(provenanceQuery, {
		detail: `extract.ied: the project recorded as the source of an ${fileType} names itself in no Header id, the IED's owner cannot be written`,
	})
}

/**
 * The IEDs sending to the IED: the control blocks and logical nodes its inputs name in other IEDs, closed over what they
 * reference (`planClosure`): each sending IED cut to that, its connections cut to their address and the GSE / SMV of what it
 * sends; the members of a sent data set naming nothing the sender holds.
 */
async function readSenders(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'> },
): Promise<CidSenders> {
	const { iedRef } = params
	const model = await readClosureModel(query, { iedRefs: [iedRef] })
	const { ExtRef: found = [] } = await query.findDescendants(iedRef, { collect: ['ExtRef'] })
	const inputs = found.filter(isNativeRecord)
	const seeds = planSenderSeeds({ model, iedRef, inputs })
	const plan = planClosure({ model, seeds: [{ ref: iedRef, depth: 'whole' }, ...seeds] })
	// the IEDs in document order, each with its closure
	const interfaceIeds = model.IED.flatMap((ied) => {
		const closure = plan.ieds.get(ied.id)
		return closure?.depth === 'interface' ? [{ ied, closure }] : []
	})
	const subNetworkOf = new Map(
		model.ConnectedAP.map((connection) => [connection.id, connection.parent?.id]),
	)
	return {
		roots: interfaceIeds.map(({ ied, closure }) => ({
			ref: { tagName: 'IED', id: ied.id },
			depth: 'interface',
			uuids: closure.keep?.uuids ?? new Set<string>(),
			controlBlocks: new Set(closure.keep?.controlBlocks.map((block) => block.id)),
		})),
		senders: interfaceIeds.map(({ ied, closure }) => ({
			ied: { tagName: 'IED', id: ied.id },
			name: readAttribute({ record: ied, name: 'name' }),
			controlBlocks: [...(closure.keep?.controlBlocks ?? [])],
			logicalNodes: [...(closure.keep?.logicalNodes ?? [])],
			leaveOut: closure.leaveOut,
			engRight: closure.engRight,
		})),
		connections: new Map(
			[...plan.connections].map(([id, connection]) => [
				id,
				{ subNetwork: subNetworkOf.get(id), leaveOut: connection.leaveOut },
			]),
		),
		unresolvedMembers: [...plan.unresolvedMembers],
	}
}

/** What the Communication leaves out once the senders' connections are written: each with its subnetwork, cut inside. */
function withSenderConnections(params: {
	leaveOut: ReadonlySet<string>
	connections: CidSenders['connections']
}): ReadonlySet<string> {
	const { leaveOut, connections } = params
	const written = new Set(
		[...connections].flatMap(([id, connection]) => [
			id,
			...(connection.subNetwork ? [connection.subNetwork] : []),
		]),
	)
	return new Set([
		...[...leaveOut].filter((id) => !written.has(id)),
		...[...connections.values()].flatMap((connection) => [...connection.leaveOut]),
	])
}

/** The IED's own list of the minimum project files it needs, as the source holds it: written back exactly. */
async function readMinimumScdFiles(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'> },
): Promise<Scl.Ref<'MinRequestedSCDFiles'>[]> {
	const wrappers = await query.getChildren(params.iedRef, 'MinRequestedSCDFiles')
	return wrappers.map((wrapper) => ({ tagName: 'MinRequestedSCDFiles' as const, id: wrapper.id }))
}

/** Write the export: the file start, the IED and its types, its Communication, the identities and the provenance. */
async function writeRealIedExport(
	tx: Core.Transaction<Config>,
	params: { params: RealIedExtractParams; iedName: string; read: RealIedExport },
): Promise<void> {
	const { iedName, read } = params
	const { sourceQuery, provenanceQuery = sourceQuery, iedRef, fileType } = params.params
	const targetParent = await tx.getRoot()
	await startFile(tx, {
		as: params.params.as ?? 'new',
		filename: iedName,
		header: {
			fileType,
			tool: params.params.tool,
			...(params.params.nameStructure ? { nameStructure: params.params.nameStructure } : {}),
		},
		item: {
			who: params.params.who,
			what: REAL_IED_EXPORT_FILES[fileType].initialization,
			why: 'IED configuration was extracted from a project file',
		},
	})
	const cloned = await deep(tx, {
		sourceQuery,
		ref: iedRef,
		targetParent,
		leaveOut: read.selection.leaveOut,
		withTypes: { keepNameFrom: 'source' },
		// an ICD records no file the IED came from
		...(fileType === 'ICD' ? { omit: [...ICD_OMITTED_LISTS] } : {}),
	})
	await applyRecordEdits(tx, { edits: read.selection.edits, cloneMappings: cloned.cloneMappings })
	const cloneMappings: Scl.CloneMapping[] = [...cloned.cloneMappings]
	for (const ref of read.linked.satelliteRefs) {
		const communication = await deep(tx, {
			sourceQuery,
			ref,
			targetParent,
			withTypes: false,
			leaveOut: read.communicationLeaveOut,
		})
		cloneMappings.push(...communication.cloneMappings)
	}
	const clonedIed = { tagName: 'IED', id: cloned.record.id } as const
	if (fileType === 'ICD') {
		await writeProcessIcd(tx, {
			sourceQuery,
			read,
			iedRef,
			iedName,
			iedMappings: cloneMappings,
			ied: clonedIed,
		})
	} else {
		await writeCidOrIid(tx, { sourceQuery, targetParent, read, cloneMappings, ied: clonedIed })
	}
	await rewriteMinimumScdFiles(tx, { sourceQuery, ied: clonedIed, sources: read.minimumScdFiles })
	await writeProvenance(tx, {
		sourceQuery: provenanceQuery,
		target: { anchor: 'document', fileType: read.sourceFileType },
	})
}

/** The senders and the substation part of a CID or an IID, written once the IED and its connections are: identity first, then the owner. */
async function writeCidOrIid(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		targetParent: Parameters<typeof deep>[1]['targetParent']
		read: RealIedExport
		cloneMappings: readonly Scl.CloneMapping[]
		ied: Scl.Ref<'IED'>
	},
): Promise<void> {
	const { sourceQuery, targetParent, read, cloneMappings, ied } = params
	const senderMappings = await writeSenders(tx, {
		sourceQuery,
		targetParent,
		senders: read.senders,
	})
	await finalizeClonedIdentity(tx, {
		cloneMappings: [...cloneMappings, ...senderMappings],
		mode: 'keep',
	})
	// the substation part comes once the IED holds its own uuids: what it maps to is then there to keep
	if (read.process) await writeProcessPart(tx, { sourceQuery, process: read.process })
	if (read.owner) await tx.update(ied, { attributes: { owner: read.owner } })
}

/**
 * The IED of a process ICD and its substation part: the IED takes uuids of its own, the substation part keeps the project's
 * with its links to the IED on them, and the IED loses the project state it holds before it is named, the rename of an
 * IED holding an engineering right leaving the references inside it as they are.
 */
async function writeProcessIcd(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		read: RealIedExport
		/** The IED in the source, and its name there. */
		iedRef: Scl.Ref<'IED'>
		iedName: string
		iedMappings: readonly Scl.CloneMapping[]
		ied: Scl.Ref<'IED'>
	},
): Promise<void> {
	const { sourceQuery, read, iedRef, iedName, iedMappings, ied } = params
	const processMappings = read.process
		? await cloneIedProcess(tx, { sourceQuery, plan: read.process })
		: []
	await writeProcessIcdIdentity(tx, { iedMappings, processMappings })
	if (read.process)
		await applyRecordEdits(tx, { edits: read.process.edits, cloneMappings: processMappings })
	await tx.update(ied, {
		attributes: Object.fromEntries(ICD_PROJECT_ATTRIBUTES.map((name) => [name, undefined])),
	})
	await nameProcessIcd(tx, {
		ied,
		processMappings,
		topLevels: readProcessTopLevels({ roots: read.process?.roots ?? [] }),
	})
	// the values naming a logical device of the IED by its name follow the rename: a clone written under its name is no rename for the commit
	await followCarriedNames(tx, {
		sourceQuery,
		placed: [
			{
				source: iedRef,
				placed: ied,
				sourceName: iedName,
				name: TEMPLATE_NAME,
				cloneMappings: iedMappings,
				connections: [],
			},
		],
		cloneMappings: [],
	})
}

/** The substation part related to the IED: its frames cloned with the project's identifiers, its cut references applied. */
async function writeProcessPart(
	tx: Core.Transaction<Config>,
	params: { sourceQuery: Core.Query<Config>; process: IedProcessPlan },
): Promise<void> {
	const { sourceQuery, process } = params
	const processMappings = await cloneIedProcess(tx, { sourceQuery, plan: process })
	await finalizeClonedIdentity(tx, { cloneMappings: processMappings, mode: 'keep' })
	await applyRecordEdits(tx, { edits: process.edits, cloneMappings: processMappings })
}

/** Each sending IED, cut to what it sends, with the types its logical nodes use, marked not engineered in the file. */
async function writeSenders(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		targetParent: Parameters<typeof deep>[1]['targetParent']
		senders: readonly CidSender[]
	},
): Promise<Scl.CloneMapping[]> {
	const { sourceQuery, targetParent, senders } = params
	const mappings: Scl.CloneMapping[] = []
	for (const sender of senders) {
		const cloned = await deep(tx, {
			sourceQuery,
			ref: sender.ied,
			targetParent,
			leaveOut: sender.leaveOut,
			withTypes: { keepNameFrom: 'source' },
		})
		await tx.update(
			{ tagName: 'IED', id: cloned.record.id },
			{ attributes: { engRight: sender.engRight } },
		)
		mappings.push(...cloned.cloneMappings)
	}
	return mappings
}

/**
 * The IED's list of minimum project files exactly as the source holds it: written content may stamp the file being written
 * into it, so the cloned lists are replaced by fresh copies of the source's, last.
 */
async function rewriteMinimumScdFiles(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		ied: Scl.Ref<'IED'>
		sources: readonly Scl.Ref<'MinRequestedSCDFiles'>[]
	},
): Promise<void> {
	const { sourceQuery, ied, sources } = params
	const written = await tx.getChildren(ied, 'MinRequestedSCDFiles')
	for (const wrapper of written) await tx.delete(wrapper)
	for (const ref of sources)
		await deep(tx, { sourceQuery, ref, targetParent: ied, withTypes: false })
}
