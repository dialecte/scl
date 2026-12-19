import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * Each group of references the report lists, read for a person: id, suggestion, its rows (holder -> target, effect), rows
 * sorted. Not `describeReferenceGroups` of the asd / fsd copy tests: those are private to their files, and a shared one
 * would move frozen tests.
 */
export function describeKeptReferenceGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind === 'references')
		.map(function describeGroup(group) {
			const rows = (group.references ?? [])
				.map((row) => `${row.holder.id} -> ${row.target.id} ${row.effect}`)
				.sort()
				.join(', ')
			return `${group.id} ${group.suggestedAction}: ${rows}`
		})
		.sort()
}

/** The groups of the report that are no references, by what they do and the tag they place: `added Bay`. */
export function describePlacedGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind !== 'references')
		.map((group) => `${group.change} ${group.primary.tagName}`)
		.sort()
}

/** The shared rows of the report (categories, roles), read for a person: tag, id, where it lands, locked or open. */
export function describeSharedLandings(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map(function describeRow(mapping) {
			const landing =
				mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing.id : 'create'
			return `${mapping.tagName} ${mapping.id} → ${landing} ${mapping.locked ? 'locked' : 'open'}`
		})
		.sort()
}
