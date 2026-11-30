import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { RELATIVE_IED_NAME } from '@/v2019C1/constants/naming'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { resolveTuples } from '@/v2019C1/extensions/reference/query/resolve/resolve-tuple'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	AssertInputProposalsOfferedParams,
	ExternalInput,
	InputBindingsOfParams,
	InputProposalsByIed,
	IsExternalInputParams,
	ReadInputProposalsParams,
} from './input-proposals.types'
import type { InputBindings } from './place-carried-ieds.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { InputProposal } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The inputs of the carried IEDs the report proposes to bind, per IED: each input (`ExtRef`) naming by its `iedName` an
 * IED the placement does not carry (one the file holds for another unit included), with the elements of the project its
 * names name (as the commit resolves a reference created by names, `resolveTuples`). An input whose names name nothing in the project is not proposed. Nothing is
 * bound. The template's inputs are read once, the project's targets once, whatever the number of inputs.
 */
export async function readInputProposals(
	query: Core.Query<Config>,
	params: ReadInputProposalsParams,
): Promise<InputProposalsByIed> {
	const inputs = await readExternalInputs(params)
	if (inputs.length === 0) return new Map()
	// an input names its IED by name: where it sits in the project is not read
	const parent: Scl.Ref<Scl.ElementsOf> = params.projectRoot
	const resolved = await resolveTuples(query, {
		references: inputs.map(function draftOf({ input }) {
			return { reference: { tagName: input.tagName, attributes: attributesOf(input) }, parent }
		}),
	})
	const proposed = inputs.flatMap(function proposalOf({ input, iedId }, position) {
		const candidates = (resolved[position] ?? []).map((pair) => pair.target)
		if (candidates.length === 0) return []
		const proposal: InputProposal = { input: toRef(input), candidates }
		return [{ iedId, proposal }]
	})
	const byIed = Map.groupBy(proposed, (entry) => entry.iedId)
	return new Map(
		[...byIed].map(([iedId, entries]) => [iedId, entries.map((entry) => entry.proposal)]),
	)
}

/**
 * Refuse a consumer's choice of bindings the report does not offer: an input it does not propose, or an element it does
 * not offer for that input (`INPUT_PROPOSAL_NOT_OFFERED`, the first one). `'none'` and `'all'` name nothing.
 */
export function assertInputProposalsOffered(params: AssertInputProposalsOfferedParams): void {
	const { instances, inputProposals } = params
	if (!inputProposals || typeof inputProposals === 'string') return
	const offered = new Map(
		instances
			.flatMap((instance) => instance.inputProposals ?? [])
			.map((proposal) => [proposal.input.id, proposal]),
	)
	for (const [inputId, candidate] of inputProposals) {
		const proposal = offered.get(inputId)
		if (!proposal) {
			throwDialecteError(SCL_ERRORS.INPUT_PROPOSAL_NOT_OFFERED, {
				meta: { input: { id: inputId } },
				detail: `a binding is chosen for "${inputId}", which is no input the report proposes`,
			})
		}
		const isOffered = proposal.candidates.some(
			(offer) => offer.tagName === candidate.tagName && offer.id === candidate.id,
		)
		if (isOffered) continue
		throwDialecteError(SCL_ERRORS.INPUT_PROPOSAL_NOT_OFFERED, {
			meta: {
				input: { id: inputId },
				candidate: { tagName: candidate.tagName, id: candidate.id },
			},
			detail: `the input "${inputId}" is bound to ${candidate.tagName} "${String(candidate.id)}", which the report does not offer for it`,
		})
	}
}

/**
 * The inputs of the carried IEDs naming an IED the placement does not carry, with the IED each sits in: the template's
 * inputs read once, the IED above each input in one ancestry read.
 */
async function readExternalInputs(params: ReadInputProposalsParams): Promise<ExternalInput[]> {
	const { sourceQuery, carriedIeds } = params
	if (carriedIeds.length === 0) return []
	const carriedIds = new Set(carriedIeds.map((carried) => carried.ied.id))
	const carriedNames = new Set(carriedIeds.map((carried) => carried.name))
	const inputs = await sourceQuery.getRecordsByTagName('ExtRef')
	if (inputs.length === 0) return []
	const ancestries = await sourceQuery.findAncestorsOfEach(inputs, { stopAtTagName: 'IED' })
	return inputs.flatMap(function externalInput(input, position): ExternalInput[] {
		const ied = (ancestries[position] ?? []).find((ancestor) => ancestor.tagName === 'IED')
		if (!ied || !carriedIds.has(ied.id)) return []
		if (!isExternalInput({ input, carriedNames })) return []
		return [{ input: input as AnyRawRecord, iedId: ied.id }]
	})
}

/**
 * Whether an input of a carried IED names an IED the placement does not carry: by its name, neither one of the carried
 * IEDs' nor the IED it sits in (`@`).
 */
export function isExternalInput(params: IsExternalInputParams): boolean {
	const { input, carriedNames } = params
	const iedName = readAttribute({ record: input, name: 'iedName', defaults: 'none' })
	return Boolean(iedName) && iedName !== RELATIVE_IED_NAME && !carriedNames.has(iedName ?? '')
}

/**
 * The project elements each input of the carried IEDs is bound to, as the consumer's choice says over what the report
 * proposes: every candidate of every proposed input (`'all'`), the one chosen for each input the map names, none
 * (`'none'`, the default).
 */
export function inputBindingsOf(params: InputBindingsOfParams): InputBindings {
	const { instances, inputProposals } = params
	if (!inputProposals || inputProposals === 'none') return new Map()
	const proposals = instances.flatMap((instance) => instance.inputProposals ?? [])
	if (inputProposals === 'all') {
		return new Map(proposals.map(({ input, candidates }) => [input.id ?? '', candidates]))
	}
	return new Map([...inputProposals].map(([inputId, candidate]) => [inputId, [candidate]]))
}

/** A record's attributes, by name. */
function attributesOf(record: AnyRawRecord): Record<string, string> {
	return Object.fromEntries(record.attributes.map((attribute) => [attribute.name, attribute.value]))
}
