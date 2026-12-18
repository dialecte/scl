import type {
	AppliedRefHolder,
	AppliedRefScan,
	MissingAppliedRefsParams,
} from './report-after-commit-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * Every holder of an `appliedRef` of a report, and those whose record the committed document no longer holds as lines
 * `<where> <tag> <source id> -> missing`, sorted (`missing` empty: the report is true; `scanned` says how many holders it
 * read, so a report that annotates nothing cannot pass for a true one). The holders are the four `annotateInstance` and
 * `clearAnnotations` walk: the tree nodes, the primary and the companions of each group (children included), the mappings
 * of each instance and the mappings of the report; a node reached twice counts once. Read after the commit, so the commit
 * hooks have run; the named records are read once.
 */
export async function missingAppliedRefs(
	params: MissingAppliedRefsParams,
): Promise<AppliedRefScan> {
	const { query, report } = params
	const holders: AppliedRefHolder[] = []
	const seen = new Set<DiffNode>()

	function collectNode(params: { node: DiffNode; where: string }): void {
		const { node, where } = params
		if (seen.has(node)) return
		seen.add(node)
		if (node.appliedRef) {
			holders.push({
				where,
				tagName: node.tagName,
				sourceId: node.sourceRef?.id ?? '-',
				applied: node.appliedRef as Scl.Ref<Scl.ElementsOf>,
			})
		}
		for (const child of node.children) collectNode({ node: child, where })
	}

	for (const instance of report.instances) {
		collectNode({ node: instance.tree, where: 'tree' })
		for (const group of instance.groups) {
			for (const node of [group.primary, ...group.companions]) collectNode({ node, where: 'group' })
		}
	}
	const mappings = [
		...report.instances.flatMap((instance) =>
			instance.mappings.map((mapping) => ({ mapping, where: 'instance mapping' })),
		),
		...report.mappings.map((mapping) => ({ mapping, where: 'report mapping' })),
	]
	for (const { mapping, where } of mappings) {
		if (!mapping.appliedRef) continue
		holders.push({
			where,
			tagName: mapping.tagName,
			sourceId: mapping.sourceId ?? mapping.id,
			applied: mapping.appliedRef as Scl.Ref<Scl.ElementsOf>,
		})
	}

	const records = await query.any.getRecords(holders.map(({ applied }) => applied))
	const missing = holders
		.flatMap(({ where, tagName, sourceId }, index) =>
			records[index] ? [] : [`${where} ${tagName} ${sourceId} -> missing`],
		)
		.sort()
	return { scanned: holders.length, missing }
}
