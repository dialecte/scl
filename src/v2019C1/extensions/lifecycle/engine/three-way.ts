import { baseAttributesOf, baseTextOf, pairedIdsOf } from './base-value'
import { classifyAttribute } from './change-ownership'
import { projectOwnedAttributes } from './project-owned-attributes'
import { NO_THREE_WAY } from './three-way.constants'
import { visibleAttributes } from './visible-attributes'

import { readAttributes } from '@/v2019C1/helpers'

import type { EditDecision } from './not-permitted.types'
import type {
	AttributeVerdict,
	AttributeVerdictsParams,
	ReadThreeWayParams,
	ThreeWayAttribute,
	ThreeWayDecisionOfParams,
	ThreeWayItem,
	ThreeWayOutcome,
	ThreeWayValues,
	ThreeWayView,
} from './three-way.types'

/** What one item comes to, given the value the base held and what the project and the newer version hold now. */
export function threeWayOf(values: ThreeWayValues): ThreeWayOutcome {
	const { base, mine, theirs } = values
	const projectChanged = mine !== base
	const theirsChanged = theirs !== base
	if (mine === theirs) return 'none'
	if (!projectChanged) return 'theirs'
	if (!theirsChanged) return 'mine'
	return 'conflict'
}

/**
 * The settable values of an update given the version the IED was placed from, compared three ways, once per update:
 * every `Val` of a pair whose base holds a `Val` the project may set (a supervision reference is the project's own and
 * stays out). The decisions are the consumer's `takeOver` and `keep`; a conflict none names is `undecided`.
 */
export function readThreeWay(params: ReadThreeWayParams): ThreeWayView {
	const { basePairing, policy, settableValues, decisions } = params
	if (!basePairing) return { ...NO_THREE_WAY, decisions }
	const values = new Map<string, ThreeWayItem>()
	const attributes = new Map<string, ReadonlyMap<string, ThreeWayAttribute>>()
	const undecided = new Set<string>()
	for (const [theirsId, projectId] of pairedIdsOf(basePairing)) {
		const own = readSharedAttributes({ ...params, basePairing, theirsId, projectId })
		if (own.size > 0) {
			attributes.set(projectId, own)
			if (
				[...own.values()].some((item) => item.outcome === 'conflict') &&
				threeWayDecision({ decisions, instanceId: projectId }) === undefined
			)
				undecided.add(projectId)
		}
		if (!settableValues.has(theirsId) || policy.supervisionValues.has(theirsId)) continue
		const theirs = basePairing.theirsById.get(theirsId)
		const project = basePairing.projectById.get(projectId)
		if (!theirs || !project || theirs.tagName !== 'Val') continue
		const base = baseTextOf({ pairing: basePairing, instanceNode: theirs })
		if (base === undefined) continue
		const outcome = threeWayOf({
			base,
			mine: project.value.trim(),
			theirs: theirs.value.trim(),
		})
		values.set(theirsId, { outcome, base, projectId })
		if (
			outcome === 'conflict' &&
			threeWayDecision({ decisions, instanceId: projectId }) === undefined
		)
			undecided.add(projectId)
	}
	return { values, attributes, decisions, undecided }
}

/** What the consumer decided of the items of one project element, when it decided. */
export function threeWayDecisionOf(params: ThreeWayDecisionOfParams): EditDecision | undefined {
	return threeWayDecision({ decisions: params.view.decisions, instanceId: params.instanceId })
}

function threeWayDecision(params: {
	decisions: ThreeWayView['decisions']
	instanceId: string
}): EditDecision | undefined {
	return params.decisions.ids.get(params.instanceId) ?? params.decisions.fallback
}

/**
 * The attributes of a pair the classifier calls shared (a setting the system tool may configure, a logical node's
 * `prefix` or `inst` the device does not fix, a `desc`) that the project and the newer version differ on, each compared
 * with the base's, as the walk reads them. What the project owns on its element anyway is not compared.
 */
function readSharedAttributes(
	params: ReadThreeWayParams & {
		basePairing: NonNullable<ReadThreeWayParams['basePairing']>
		theirsId: string
		projectId: string
	},
): Map<string, ThreeWayAttribute> {
	const { basePairing, policy, theirsId, projectId, namesFollow } = params
	const items = new Map<string, ThreeWayAttribute>()
	const theirs = basePairing.theirsById.get(theirsId)
	const project = basePairing.projectById.get(projectId)
	if (!theirs || !project || theirs.tagName === 'Val') return items
	if (!basePairing.theirsToBase.has(theirsId)) return items
	const theirsAttributes = readAttributes({ record: theirs, defaults: 'none' })
	const projectAttributes = readAttributes({ record: project, defaults: 'none' })
	const mine = visibleAttributes({
		record: project,
		attributes: projectAttributes,
		counterpartAttributes: theirsAttributes,
		namesFollow,
	})
	const newer = visibleAttributes({
		record: theirs,
		attributes: theirsAttributes,
		counterpartAttributes: projectAttributes,
		namesFollow,
	})
	const base = baseAttributesOf({ pairing: basePairing, instanceNode: theirs, namesFollow })
	const owned = projectOwnedAttributes({
		tagName: project.tagName,
		instanceAttributes: projectAttributes,
		sourceAttributes: theirsAttributes,
		sourceRecord: theirs,
		namesFollow,
		projectNamesLogicalDevices: params.projectNamesLogicalDevices,
	}).attributes
	for (const name of new Set([...Object.keys(mine), ...Object.keys(newer)])) {
		if (mine[name] === newer[name] || owned.has(name)) continue
		if (
			classifyAttribute({ tagName: theirs.tagName, recordId: theirsId, name, policy }).ownership !==
			'shared'
		)
			continue
		const outcome = threeWayOf({ base: base[name], mine: mine[name], theirs: newer[name] })
		items.set(name, { outcome, ...(base[name] === undefined ? {} : { base: base[name] }) })
	}
	return items
}

/**
 * What the update does with each attribute of one project element the project and the newer version differ on: the
 * report lists it and the apply writes it alike. A decision takes the newer version over, or keeps the project's.
 */
export function attributeVerdictsOf(
	params: AttributeVerdictsParams,
): Map<string, AttributeVerdict> {
	const { view, instanceId } = params
	const decision = threeWayDecisionOf(params)
	return new Map(
		[...(view.attributes.get(instanceId) ?? [])].map(([name, item]): [string, AttributeVerdict] => {
			const base = item.base === undefined ? {} : { base: item.base }
			if (item.outcome === 'theirs') return [name, { verdict: 'write', ...base }]
			if (decision === 'take') return [name, { verdict: 'write', ...base, takenOver: true }]
			if (item.outcome === 'mine')
				return [name, { verdict: 'keep', ...base, reason: 'project-change' }]
			return [
				name,
				{
					verdict: 'keep',
					...base,
					reason: 'changed-on-both-sides',
					...(decision === undefined ? { undecided: true as const } : {}),
				},
			]
		}),
	)
}
