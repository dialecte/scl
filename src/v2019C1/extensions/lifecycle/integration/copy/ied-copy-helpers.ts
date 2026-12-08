import { ref } from './copy-helpers'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import type { IedCopyCase } from './copy-helpers.types'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
	OutsideReference,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** The copy of the IED of a record id (P1 `p1`, P2 `p2`, ...) beside it. */
// dialecte-allow duplicate-read: a test case of the copy verb, the report one reads the source file
export function iedCopyOf(id: string): IedCopyCase {
	return { verb: 'ied', ref: ref('IED', id), anchor: PROJECT_ROOT }
}

/** The IED of a name, as an XPath step. */
// dialecte-allow duplicate-read: an XPath step of a test query, not a read
export function iedNamed(name: string): string {
	return `//default:IED[@name="${name}"]`
}

/** Every node a report lists: each instance's tree, each group's primary and companions, and what is below them. */
// dialecte-allow duplicate-read: the report one is private and also walks update flags; this one lists nodes only
export function reportNodes(report: DiffReport): DiffNode[] {
	const seen = new Set<DiffNode>()
	const pending = report.instances.flatMap((instance) => [
		instance.tree,
		...instance.groups.flatMap((group) => [group.primary, ...group.companions]),
	])
	while (pending.length > 0) {
		const node = pending.pop() as DiffNode
		if (seen.has(node)) continue
		seen.add(node)
		pending.push(...node.children)
	}
	return [...seen]
}

/** The codes of the warnings a report carries, sorted, each once. */
export function warningCodes(report: DiffReport): string[] {
	return [...new Set((report.warnings ?? []).map((warning) => warning.code))].sort()
}

/** The warnings of a code a report carries. */
export function warningsOf<GenericCode extends ReportWarning['code']>(params: {
	report: DiffReport
	code: GenericCode
}): Extract<ReportWarning, { code: GenericCode }>[] {
	const { report, code } = params
	return (report.warnings ?? []).filter(
		(warning): warning is Extract<ReportWarning, { code: GenericCode }> => warning.code === code,
	)
}

/** The rows of every group of references a report lists. */
export function referenceRows(report: DiffReport): OutsideReference[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => group.references ?? [])
}

/** The consumer's decision for the groups of references of the families, every other group at its suggestion. */
export function decideFamilies(
	families: Readonly<Record<string, 'accept' | 'skip'>>,
): (report: DiffReport) => DecisionMap {
	return function decide() {
		return new Map(
			Object.entries(families).map(([family, decision]) => [
				`outside-references:${family}`,
				decision,
			]),
		)
	}
}
