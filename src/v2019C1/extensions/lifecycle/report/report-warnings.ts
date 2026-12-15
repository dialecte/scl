import { startsFromNamedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'
import { REFERENCE_UUIDS_BY_TAG } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'

import type { NodeVisit } from './report-warnings.types'
import type { Scl } from '@/v2019C1/config'
import type {
	DeviceIdentityChange,
	DecisionGroup,
	DiffNode,
	DiffReport,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * What the report did that the consumer should know of, read from its nodes: each reference paired by name, each
 * element paired in order among identical ones, each paired by key (once for all, `keys-paired`, in an IED update started
 * from the IED the consumer names), and each control block whose revision a data set
 * change cannot raise, once, wherever the report lists it (an instance's tree, a group's primary or companions); and
 * each satellite an
 * application's role refers to that its placement does not place; and each reference of what a placement places naming
 * what it does not place, once; and an IED update started from the IED the consumer names reading a file of another
 * manufacturer or product type (`device-identity-differs`).
 */
export function collectReportWarnings(report: DiffReport): ReportWarning[] {
	const visits = reportNodes(report)
	// an update started from the IED the consumer names pairs every element by key: told once, as `keys-paired`
	const keyPaired = visits.filter(
		({ node, startedFrom }) => startedFrom && node.pairedByKey !== undefined,
	)
	const others = visits.filter((visit) => !keyPaired.includes(visit))
	const notPlaced: ReportWarning[] = report.instances.flatMap(function notPlacedOf(instance) {
		return (instance.satellitesNotPlaced ?? []).map(function warnOf(source): ReportWarning {
			return { code: 'satellite-not-placed', source }
		})
	})
	return [
		...firstOfEach(visits.flatMap(({ node }) => referenceWarnings(node))),
		...firstOfEach(others.flatMap(({ node }) => twinWarnings(node))),
		...firstOfEach(others.flatMap(({ node }) => keyWarnings(node))),
		...keysPairedWarning(keyPaired.map(({ node }) => node)),
		...firstOfEach(
			visits.flatMap(({ node }) =>
				notRaisedWarnings(node).map((warning) => [warning.reference.id ?? '', warning] as const),
			),
		),
		...firstOfEach(
			visits.flatMap(({ node }) =>
				revisionWarnings(node).map((warning) => [warning.reference.id ?? '', warning] as const),
			),
		),
		...firstOfEach(visits.flatMap(({ node }) => dataSetWarnings(node))),
		...notPlaced,
		...referencesNotPlacedOf(report),
		...report.instances.flatMap(deviceIdentityWarnings),
		...report.instances.flatMap(supervisionWarnings),
	]
}

/**
 * The warning of an IED update started from the IED the consumer names whose file's IED names another manufacturer or
 * product type: read from the attribute changes of the instance's IED; none for an update found by lineage.
 */
function deviceIdentityWarnings(instance: ReportInstance): ReportWarning[] {
	const { tree } = instance
	if (instance.correlation !== 'started-from' || !tree.instanceRef) return []
	const manufacturer = identityChangeOf({
		node: tree,
		name: 'manufacturer' satisfies Scl.AttributesOf<'IED'>,
	})
	const type = identityChangeOf({ node: tree, name: 'type' satisfies Scl.AttributesOf<'IED'> })
	if (!manufacturer && !type) return []
	return [
		{
			code: 'device-identity-differs',
			instance: tree.instanceRef,
			...(manufacturer ? { manufacturer } : {}),
			...(type ? { type } : {}),
		},
	]
}

/**
 * The warnings of the device's supervision limits, one per category: the findings the engine read on the instance's IED,
 * told against the IED the update changes.
 */
function supervisionWarnings(instance: ReportInstance): ReportWarning[] {
	const { tree } = instance
	if (!tree.instanceRef) return []
	const ied = tree.instanceRef
	return (tree.supervisionFindings ?? []).map(function warnOf(finding): ReportWarning {
		return finding.kind === 'over-max'
			? {
					code: 'supervision-over-max',
					instance: ied,
					lnClass: finding.lnClass,
					maximum: finding.maximum,
					written: finding.written,
				}
			: {
					code: 'supervision-last-removed',
					instance: ied,
					lnClass: finding.lnClass,
					logicalNode: finding.logicalNode,
				}
	})
}

/** A field naming the device the IED node's attribute changes list, as the project holds it and as the file does. */
function identityChangeOf(params: {
	node: DiffNode
	name: string
}): DeviceIdentityChange | undefined {
	const change = params.node.attributeChanges?.find(function named(entry) {
		return entry.name === params.name
	})
	return change ? { before: change.before, after: change.after } : undefined
}

/**
 * Every node the report lists (an instance's tree, a group's primary and companions, and what is below each), in the
 * order the warnings are told, each with whether its instance is an update started from the IED the consumer names.
 */
function reportNodes(report: DiffReport): NodeVisit[] {
	const pending: NodeVisit[] = report.instances.flatMap((instance) =>
		[instance.tree, ...instance.groups.flatMap(listedNodes)].map((node) => ({
			node,
			startedFrom: startsFromNamedIed(instance),
		})),
	)
	const visits: NodeVisit[] = []
	while (pending.length > 0) {
		const visit = pending.pop() as NodeVisit
		visits.push(visit)
		pending.push(
			...visit.node.children.map((child) => ({ node: child, startedFrom: visit.startedFrom })),
		)
	}
	return visits
}

/** The warnings of a reference node: paired by name, re-targets left unresolved; keyed so each is told once. */
function referenceWarnings(node: DiffNode): (readonly [string, ReportWarning])[] {
	const id = node.instanceRef?.id
	if (!node.instanceRef || !id) return []
	const reference = node.instanceRef
	const byName: (readonly [string, ReportWarning])[] = node.pairedByName
		? [
				[
					id,
					{
						code: 'reference-paired-by-name',
						reference,
						...(node.sourceRef ? { source: node.sourceRef } : {}),
						lineage: node.pairedByName,
					},
				],
			]
		: []
	const unresolved = (node.retargetUnresolved ?? []).map(
		(entry) =>
			[
				`${id}|${entry.attribute}`,
				{ code: 'reference-retarget-unresolved', reference, ...entry },
			] as const,
	)
	return [...byName, ...unresolved]
}

/** The warning of a data set whose entries the update removes because the device decides them, keyed by the data set. */
function dataSetWarnings(node: DiffNode): (readonly [string, ReportWarning])[] {
	const id = node.instanceRef?.id
	if (!node.instanceRef || !id || node.tagName !== 'DataSet') return []
	const reason = node.children.find(
		(child) =>
			child.change === 'removed' &&
			(child.reason === 'data-set-fixed' || child.reason === 'data-set-over-max'),
	)?.reason
	if (reason !== 'data-set-fixed' && reason !== 'data-set-over-max') return []
	return [[id, { code: 'data-set-entries-removed', dataSet: node.instanceRef, reason }]]
}

/** The warning of an element paired by its key, keyed by the instance element. */
function keyWarnings(node: DiffNode): (readonly [string, ReportWarning])[] {
	const id = node.instanceRef?.id
	if (!node.instanceRef || !id || node.pairedByKey === undefined) return []
	return [
		[
			id,
			{
				code: 'element-paired-by-key',
				reference: node.instanceRef,
				...(node.sourceRef ? { source: node.sourceRef } : {}),
				key: node.pairedByKey,
			},
		],
	]
}

/** The warning of an element paired in order among identical ones, keyed by the instance element. */
function twinWarnings(node: DiffNode): (readonly [string, ReportWarning])[] {
	const id = node.instanceRef?.id
	if (!node.instanceRef || !id || !node.pairedAmongTwins) return []
	return [
		[
			id,
			{
				code: REFERENCE_UUIDS_BY_TAG.has(node.tagName)
					? 'identical-references-paired-in-order'
					: 'identical-elements-paired-in-order',
				reference: node.instanceRef,
				...(node.sourceRef ? { source: node.sourceRef } : {}),
			},
		],
	]
}

/** The warnings in order, the first of each key only. */
function firstOfEach(entries: readonly (readonly [string, ReportWarning])[]): ReportWarning[] {
	const seen = new Map<string, ReportWarning>()
	for (const [key, warning] of entries) if (!seen.has(key)) seen.set(key, warning)
	return [...seen.values()]
}

/** The one warning of the key pairings of an update started from the IED the consumer names; none when none paired. */
function keysPairedWarning(nodes: readonly DiffNode[]): ReportWarning[] {
	const ids = new Set(nodes.flatMap((node) => (node.instanceRef?.id ? [node.instanceRef.id] : [])))
	if (ids.size === 0) return []
	const twins = new Map(
		nodes.flatMap((node) =>
			node.pairedAmongTwins && node.instanceRef?.id
				? [[node.instanceRef.id, node.instanceRef] as const]
				: [],
		),
	)
	return [{ code: 'keys-paired', count: ids.size, twins: [...twins.values()] }]
}

/** The nodes a group lists: its primary and its companions. */
function listedNodes(group: DecisionGroup): DiffNode[] {
	return [group.primary, ...group.companions]
}

/** Each reference of what a placement places naming what it does not place, once. */
function referencesNotPlacedOf(report: DiffReport): ReportWarning[] {
	// a reference met by several passes (the frame and its diff, a function and its instance's) is told of once
	const referencesNotPlaced = new Map<string, ReportWarning>()
	for (const instance of report.instances) {
		for (const outside of instance.referencesNotPlaced ?? []) {
			if (!referencesNotPlaced.has(outside.reference.id))
				referencesNotPlaced.set(outside.reference.id, { code: 'reference-not-placed', ...outside })
		}
	}
	return [...referencesNotPlaced.values()]
}

/**
 * The name plate revision this node's `Val` is that the update does not raise, as a warning: `reference` the project's
 * `Val`, `value` the one the raise starts from (the greater of the project's and the file's).
 */
function revisionWarnings(
	node: DiffNode,
): Extract<ReportWarning, { code: 'revision-not-raised' }>[] {
	const { revisionNotRaised, sourceRef, instanceRef } = node
	const reference = instanceRef ?? sourceRef
	if (!revisionNotRaised || !reference) return []
	return [
		{
			code: 'revision-not-raised',
			reference,
			attribute: revisionNotRaised.revision,
			value: revisionNotRaised.value,
			refusal: revisionNotRaised.refusal,
		},
	]
}

/** The control blocks a data set change on this node cannot raise, as warnings. */
function notRaisedWarnings(
	node: DiffNode,
): Extract<ReportWarning, { code: 'conf-rev-not-raised' }>[] {
	return (node.confRevNotRaised ?? []).map(({ controlBlock, value, refusal }) => ({
		code: 'conf-rev-not-raised',
		reference: controlBlock,
		value,
		refusal,
	}))
}

/** Whether a node, or one below it, is a reference paired by name: what the report lists even when nothing changed. */
export function holdsPairingByName(node: DiffNode): boolean {
	return node.pairedByName !== undefined || node.children.some(holdsPairingByName)
}
