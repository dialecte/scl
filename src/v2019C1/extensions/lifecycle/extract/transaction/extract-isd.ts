import { INPUT_MODES, ISD_FILE_EXTENSION, ISD_KINDS } from './ied.constants'
import { readIedSourceFileType } from './read-ied-source-file-type'
import { refuseTargetNotEmpty } from './refuse-ied-export'
import { nameTemplate, writeTemplateIdentity } from './template-identity'

import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { startFile } from '@/v2019C1/extensions/history/transaction/start-file'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { withProgressPhases } from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases'
import { IED_EXTRACT_PROGRESS_PHASES } from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases.constants'
import { readIedExportRefusals } from '@/v2019C1/extensions/lifecycle/extract/query/read-ied-export-refusals'
import { readSelectedIedName } from '@/v2019C1/extensions/lifecycle/extract/query/read-selected-ied-name'
import { applyIedProcessEdits } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-ied-process-edits'
import { applyRecordEdits } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-record-edits'
import { applySupervisionDependencies } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-supervision-dependencies'
import { cloneIedProcess } from '@/v2019C1/extensions/lifecycle/layers/ied/clone-ied-process'
import { TEMPLATE_ISD_IED_NAME } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-placement.constants'
import { planIedProcess } from '@/v2019C1/extensions/lifecycle/layers/ied/plan-ied-process'
import { readIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'
import { readIedProcessSource } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-process-source'
import { readSupervisionDependencies } from '@/v2019C1/extensions/lifecycle/layers/ied/read-supervision-dependencies'
import { removeLabels } from '@/v2019C1/extensions/lifecycle/layers/ied/remove-labels'
import { selectIedContent } from '@/v2019C1/extensions/lifecycle/layers/ied/select-ied-content'
import { readLinkedSections } from '@/v2019C1/extensions/lifecycle/linked-sections/read'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction/deep'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction/write-provenance'

import type { ExtractWarning } from './extract.types'
import type { IedExport, IedExtractResult, IsdExtractParams } from './ied.types'
import type { TemplateIdentityParams } from './template-identity.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	EnterPhase,
	IedExtractProgressPhaseKey,
} from '@/v2019C1/extensions/lifecycle/cross-cutting/progress-phases.types'
import type { SupervisionDependencyPlan } from '@/v2019C1/extensions/lifecycle/layers/ied/supervision-dependencies.types'
import type * as Core from '@dialecte/core'

/**
 * Export a specification IED into an ISD: the IED, the process part it implements and its scoped Communication, into an
 * empty target. Requires an explicit `kind` and an explicit input mode. Copies the surviving logical-node type
 * closure and preserves instance identity and vendor content. Supervision nodes, a supervision capability declaring
 * them, and foreign receiver, client, association and KDC entries are left out with source-record warnings.
 * `inputs: 'none'` leaves the inputs out; `inputs: 'later-binding'` writes each in later-binding form: its description,
 * internal address and expected data and service, an expected value it lacks taken from what it was bound to, its
 * service type equal to its expected service, nothing of that source; an input still lacking its description,
 * expected data or a service is written as it is and listed. With later-binding inputs the IED is no receiver or client of its own
 * control blocks. `internalService: true` writes a specified flow between two LNodes the file holds for the IED as an
 * internal service with no link to its input; the source keeps the service it specifies.
 * Removes FCDA depending on omitted supervision, dropping DataSets with no surviving native FCDA. Retained affected
 * Report/GSE/SV controls increment confRev by 10000 once; affected LogControls are disabled. Removed DataSets are
 * unlinked without replacing controls. Missing/invalid or overflowing counters refuse before output writes.
 * The process part holds the IED's LNodes in their substation, line or process frame, names and identifiers as in the
 * source: a function or subfunction holding none of them is left out, the levels and equipment above them stay, an
 * equipment of the frame keeps the connectivity node it connects to. A behaviour description goes only when all its
 * LNodes do, variables and process resources when they belong to the LNodes written; applications, allocation roles
 * and power system relations travel with what they name unless their option is `false`; function categories, and
 * every reference to one, never do. A specification of an input or output naming what the file does not hold stays
 * with its expected data and without that link. Each LNode gets its own naming as specified naming; data
 * specifications lose their mapping. `labels: false` leaves no label in the file.
 * Replaces the target ISD Header/history with a fresh identity and one initial item, retaining prior history only
 * as labelled inner text. Assigns the issuer and, for an instance, records the source at the Header and IED: the
 * document `provenanceQuery` names when given (what the ISD holds is still read from `sourceQuery`); a template
 * records none, the extension of that document still checked.
 * Source type follows the registered extension: .ssd is SSD; .scd, .xml or no extension is SCD, regardless of Header
 * fileType (the type of the `provenanceQuery` document when given). Other extensions are refused with
 * OPTION_NOT_AVAILABLE before writes.
 * Refuses an implemented selected IED, a target already holding an IED or a process part (a substation, line or
 * process) and an unavailable revision start.
 *
 * `kind: 'instance'` writes the IED as the project holds it: its name, the levels' names and every identifier as in
 * the project. `kind: 'template'` writes a template serving every device of a frame agreement, tied to no project: the
 * IED named `SPECIFICATION`, each substation, voltage level, bay, line and process of the process part named `TEMPLATE`
 * unless another of its tag sits beside it (levels side by side keep their names), the references in the file naming
 * them by their uuid following;
 * every element a uuid of its own, the references in the file repointed onto them; the functions and applications, with
 * what they hold, keeping the lineage of the templates they were made from, every element outside them none; no source file
 * recorded, at the Header or on the IED (the IED's own list of source files left out); the Header named `ISD_SPECIFICATION`.
 *
 * @intent extract an IED into an ISD instance, export an ISD template for a frame agreement, export an IED named SPECIFICATION with new identifiers, copy an IED with its reachable data types, export an ISD with its process part, write the inputs of an ISD in later-binding form, mark a dataflow inside one IED as internal
 */
export async function extractIsd(
	tx: Core.Transaction<Config>,
	params: IsdExtractParams,
): Promise<IedExtractResult> {
	return await withProgressPhases(tx, {
		phases: IED_EXTRACT_PROGRESS_PHASES,
		run: async function extractInPhases(enter) {
			return await extractIsdInPhases(tx, { params, enter })
		},
	})
}

/** The same steps, each entering its progress phase as it starts. */
async function extractIsdInPhases(
	tx: Core.Transaction<Config>,
	context: { params: IsdExtractParams; enter: EnterPhase<IedExtractProgressPhaseKey> },
): Promise<IedExtractResult> {
	const { params, enter } = context
	enter('check')
	const iedName = await refuseUnavailableExtraction(tx, params)
	enter('read')
	const read = await readIedExport(tx, { ...params, iedName })
	enter('write')
	await writeIedExport(tx, { params, iedName, read })
	return {
		warnings: [
			...read.selection.warnings,
			...read.process.warnings,
			...confRevNotRaisedWarnings(read.supervisionDependencies),
		],
		fileName: `${isdFileName({ kind: params.kind, iedName })}${ISD_FILE_EXTENSION}`,
		senders: [],
	}
}

/** Refuse before any write what cannot be extracted yet; the name of the selected IED otherwise. */
async function refuseUnavailableExtraction(
	tx: Core.Transaction<Config>,
	params: IsdExtractParams,
): Promise<string> {
	const { sourceQuery, iedRef } = params
	for (const option of ['kind', 'inputs'] as const) {
		const value = params[option]
		const offered = option === 'kind' ? ISD_KINDS : INPUT_MODES
		if (offered.has(String(value))) continue
		throwDialecteError(SCL_ERRORS.OPTION_NOT_AVAILABLE, {
			meta: { option, value: String(value) },
			detail: `extract.ied: an explicit ISD kind and an explicit input mode are required`,
		})
	}
	const iedName = await readSelectedIedName(sourceQuery, { iedRef })
	const refusal = (
		await readIedExportRefusals(sourceQuery, { iedRef, iedName, fileTypes: ['ISD'] })
	).ISD
	if (refusal) {
		throwDialecteError(SCL_ERRORS[refusal.key], {
			ref: iedRef,
			meta: refusal.meta,
			detail: 'extract.ied: selected source IED describes an implemented device',
		})
	}
	await refuseTargetNotEmpty(tx)
	return iedName
}

/** Everything the export writes, read and decided before the first write. */
async function readIedExport(
	tx: Core.Transaction<Config>,
	params: IsdExtractParams & { iedName: string },
): Promise<IedExport> {
	const { sourceQuery, provenanceQuery = sourceQuery, iedRef, iedName } = params
	const sourceFileType = await readIedSourceFileType(provenanceQuery)
	const selection = await selectIedContent(sourceQuery, { iedRef, iedName, inputs: params.inputs })
	const processSource = await readIedProcessSource(sourceQuery, { iedRef })
	const process = planIedProcess({
		source: processSource,
		iedRef,
		iedLeaveOut: selection.leaveOut,
		options: params,
	})
	const supervisionDependencies = await readSupervisionDependencies(sourceQuery, {
		iedRef,
		leaveOut: selection.leaveOut,
	})
	const description = await readIedCommunication(sourceQuery, { iedRef, iedName })
	const linked = await readLinkedSections(tx, {
		sourceQuery,
		description,
		removalBase: { kind: 'none' },
		// a file of its own holds nothing a shared element could be mapped onto
		landings: [],
	})
	return { sourceFileType, selection, process, supervisionDependencies, description, linked }
}

/** Write the export: the file start, the IED, its Communication and process part, then identities and provenance. */
async function writeIedExport(
	tx: Core.Transaction<Config>,
	params: { params: IsdExtractParams; iedName: string; read: IedExport },
): Promise<void> {
	const { iedName, read } = params
	const { sourceQuery, iedRef } = params.params
	const targetParent = await tx.getRoot()
	await startFile(tx, {
		as: params.params.as ?? 'new',
		filename: isdFileName({ kind: params.params.kind, iedName }),
		header: {
			fileType: 'ISD',
			tool: params.params.tool,
			...(params.params.nameStructure ? { nameStructure: params.params.nameStructure } : {}),
		},
		item: {
			who: params.params.who,
			what: 'ISD initialization',
			why: 'IED specification was extracted from a previous file',
		},
	})
	const cloned = await deep(tx, {
		sourceQuery,
		ref: iedRef,
		targetParent,
		leaveOut: read.selection.leaveOut,
		withTypes: { keepNameFrom: 'source' },
		// a template records no file it came from
		omit:
			params.params.kind === 'template'
				? ['MinRequestedSCDFiles', 'IEDSourceFiles']
				: ['MinRequestedSCDFiles'],
	})
	await applyRecordEdits(tx, { edits: read.selection.edits, cloneMappings: cloned.cloneMappings })
	const cloneMappings: Scl.CloneMapping[] = [...cloned.cloneMappings]
	for (const ref of read.linked.satelliteRefs) {
		const communication = await deep(tx, {
			sourceQuery,
			ref,
			targetParent,
			withTypes: false,
			leaveOut: read.description.leaveOut,
		})
		cloneMappings.push(...communication.cloneMappings)
	}
	const processMappings = await cloneIedProcess(tx, { sourceQuery, plan: read.process })
	await writeExportIdentity(tx, {
		kind: params.params.kind,
		iedMappings: cloneMappings,
		processMappings,
	})
	await applyIedProcessEdits(tx, { plan: read.process, cloneMappings: processMappings })
	await finishIedExport(tx, {
		params: params.params,
		read,
		ied: cloned.record,
		cloneMappings,
		processMappings,
	})
}

/** The identity of what the export cloned: an instance keeps the project's, a template takes its own. */
async function writeExportIdentity(
	tx: Core.Transaction<Config>,
	params: TemplateIdentityParams & { kind: IsdExtractParams['kind'] },
): Promise<void> {
	const { kind, iedMappings, processMappings } = params
	if (kind === 'template') {
		await writeTemplateIdentity(tx, { iedMappings, processMappings })
		return
	}
	await finalizeClonedIdentity(tx, {
		cloneMappings: [...iedMappings, ...processMappings],
		mode: 'keep',
	})
}

/**
 * The written IED's issuer and, for an instance, its provenance; the supervision dependencies, then what no ISD holds;
 * a template's names last, once everything naming them is written.
 */
async function finishIedExport(
	tx: Core.Transaction<Config>,
	params: {
		params: IsdExtractParams
		read: IedExport
		ied: Scl.RawRecord<Scl.ElementsOf>
		cloneMappings: readonly Scl.CloneMapping[]
		processMappings: readonly Scl.CloneMapping[]
	},
): Promise<void> {
	const { sourceQuery, provenanceQuery = sourceQuery, issuer, labels, kind } = params.params
	const { sourceFileType, supervisionDependencies } = params.read
	const clonedIed = { tagName: 'IED', id: params.ied.id } as const
	await tx.update(clonedIed, { attributes: { manufacturer: issuer } })
	// an instance records the project it was extracted from; a template is tied to none
	if (kind === 'instance') {
		await writeProvenance(tx, {
			sourceQuery: provenanceQuery,
			target: { anchor: 'document', fileType: sourceFileType },
		})
		await writeProvenance(tx, {
			sourceQuery: provenanceQuery,
			target: { anchor: 'ied', root: clonedIed, fileType: sourceFileType },
		})
	}
	await applySupervisionDependencies(tx, {
		// a control whose counter stays and whose data set stays has nothing to write
		plan: {
			...supervisionDependencies,
			consumers: supervisionDependencies.consumers.filter(
				({ attributes }) => Object.keys(attributes).length > 0,
			),
		},
		cloneMappings: [...params.cloneMappings],
	})
	if (labels === false) await removeLabels(tx)
	if (kind === 'template') {
		await nameTemplate(tx, { ied: clonedIed, processMappings: params.processMappings })
	}
	// Clone/update hooks, the template's rename included, may stamp the current file while content is written; an
	// extracted specification records none, so this is the last write.
	const minimumScdFiles = await tx.getChildren(clonedIed, 'MinRequestedSCDFiles')
	for (const wrapper of minimumScdFiles) await tx.delete(wrapper)
}

/** The file name of an ISD: `ISD_` and the IED's name, or the template's IED name for a template. */
function isdFileName(params: { kind: IsdExtractParams['kind']; iedName: string }): string {
	return `ISD_${params.kind === 'template' ? TEMPLATE_ISD_IED_NAME : params.iedName}`
}

/** The affected controls whose counter the extraction leaves as it is, as warnings. */
function confRevNotRaisedWarnings(plan: SupervisionDependencyPlan): ExtractWarning[] {
	return plan.consumers.flatMap(function warnOf({ source, notRaised }): ExtractWarning[] {
		if (!notRaised || source.tagName === 'LogControl') return []
		return [{ code: 'conf-rev-not-raised', reference: source, ...notRaised }]
	})
}
