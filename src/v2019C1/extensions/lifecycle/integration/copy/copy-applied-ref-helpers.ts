import {
	IED_GROUP_UUIDS,
	KEY_ATTRIBUTES,
	PROCESS_HOLDERS,
} from './copy-applied-ref-helpers.constants'

import { COPY_REFERENCE_GROUP_PREFIX } from '@/v2019C1/extensions/lifecycle/copy/copy.constants'

import type { Config, Scl } from '@/v2019C1/config'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** Where what a copy wrote lies: under the copied IED, else under the parent it was pasted under (empty before). */
export function copiedUnderOf(params: {
	applied: ApplyResult | undefined
	anchor: Scl.Ref<Scl.ElementsOf>
}): Scl.Ref<Scl.ElementsOf> {
	const { applied, anchor } = params
	const iedCopy = applied?.instances.verb === 'ied' ? applied.instances.ieds[0]?.ref : undefined
	return iedCopy ?? anchor
}

/** The decisions on the groups of references of the families named. */
export function decisionsOf(params: {
	families: Readonly<Record<string, GroupDecision>>
}): DecisionMap {
	return new Map(
		Object.entries(params.families).map(([family, decision]) => [
			`${COPY_REFERENCE_GROUP_PREFIX}${family}`,
			decision,
		]),
	)
}

/**
 * What the apply itself wrote, read in its own transaction before the commit hooks run (a hook may rewrite the document
 * after it, so this is not what the committed document holds). Each holder node of a report, once, with what its
 * appliedRef names: `group` for a node of a group of references (its primary or a companion), `tree` for any other node.
 * A holder is named by its source's key attribute; it points at `none`, or at a `copy` (not its source, under what the
 * copy wrote, holding the same key) that is `bound` (it keeps a uuid of its family) or `reduced`; anything else is said
 * as it is (`stale`, `its source`, `outside the copy`, `another holder`). The holders are those of the engine's process
 * families and those the report's groups of references carry. What a holder holds is listed too, its copy said `copy`
 * alone (it keeps no uuid of a family).
 */
// dialecte-allow duplicate-read: a test reader of appliedRefs, not the commit hook it shares words with
export async function linesOfTheApplyBeforeCommit(params: {
	applyTx: Core.Transaction<Config>
	sourceQuery: Core.Query<Config>
	report: DiffReport
	copiedUnder: Scl.Ref<Scl.ElementsOf>
}): Promise<string[]> {
	const { applyTx: query, sourceQuery, report, copiedUnder } = params
	const uuidsOf = new Map(PROCESS_HOLDERS)
	for (const instance of report.instances) {
		for (const group of instance.groups) {
			if (group.kind !== 'references') continue
			for (const row of group.references ?? []) {
				if (!uuidsOf.has(row.holder.tagName))
					uuidsOf.set(row.holder.tagName, IED_GROUP_UUIDS.get(group.id) ?? [])
			}
		}
	}
	const seen = new Set<DiffNode>()
	const nodes: { node: DiffNode; where: 'group' | 'tree'; holder: boolean }[] = []
	function collect(params: { node: DiffNode; where: 'group' | 'tree'; under?: boolean }): void {
		const { node, where, under } = params
		// each node once: the groups of references are walked first, then the tree, so a holder's descendants are reached
		// from under it before any other path
		if (seen.has(node)) return
		seen.add(node)
		const holder = uuidsOf.has(node.tagName)
		// a node of the target alone (a FunctionCatRef it already held) has no source to read
		if ((holder || under) && node.change !== 'removed' && node.sourceRef)
			nodes.push({ node, where, holder })
		for (const child of node.children) collect({ node: child, where, under: holder || under })
	}
	for (const instance of report.instances) {
		for (const group of instance.groups) {
			if (group.kind === 'references') {
				for (const node of [group.primary, ...group.companions]) collect({ node, where: 'group' })
			}
		}
		collect({ node: instance.tree, where: 'tree' })
		for (const group of instance.groups) {
			for (const node of [group.primary, ...group.companions]) collect({ node, where: 'tree' })
		}
	}
	const sources = await sourceQuery.any.getRecords(
		nodes.map(({ node }) => node.sourceRef as Scl.Ref<Scl.ElementsOf>),
	)
	const annotated = nodes.flatMap(({ node }) =>
		node.appliedRef ? [node.appliedRef as Scl.Ref<Scl.ElementsOf>] : [],
	)
	const writtenRead = await query.any.getRecords(annotated)
	const written = new Map(writtenRead.flatMap((record) => (record ? [[record.id, record]] : [])))
	const writtenRecords = [...written.values()]
	const chains = await query.findAncestorsOfEach(
		writtenRecords.map(
			(record) => ({ tagName: record.tagName, id: record.id }) as Scl.Ref<Scl.ElementsOf>,
		),
	)
	const ancestors = new Map(
		chains.map((chain, index) => [
			writtenRecords[index]!.id,
			new Set(chain.map((record) => record.id)),
		]),
	)
	const lines: string[] = []
	nodes.forEach(({ node, where, holder }, index) => {
		const sourceAttributes = attributesOf(sources[index])
		const key = KEY_ATTRIBUTES.find((name) => sourceAttributes.has(name))
		const named = `${where} ${node.tagName} ${key ? `${key}=${sourceAttributes.get(key)}` : '-'}`
		const applied = node.appliedRef?.id
		if (!applied) {
			lines.push(`${named} -> none`)
			return
		}
		const record = written.get(applied)
		if (!record) {
			lines.push(`${named} -> stale`)
			return
		}
		if (record.id === node.sourceRef?.id) {
			lines.push(`${named} -> its source`)
			return
		}
		if (!ancestors.get(record.id)?.has(copiedUnder.id ?? '')) {
			lines.push(`${named} -> outside the copy`)
			return
		}
		const writtenAttributes = attributesOf(record)
		if (key && writtenAttributes.get(key) !== sourceAttributes.get(key)) {
			lines.push(`${named} -> another holder`)
			return
		}
		if (!holder) {
			lines.push(`${named} -> copy`)
			return
		}
		const bound = (uuidsOf.get(node.tagName) ?? []).some((name) => writtenAttributes.has(name))
		lines.push(`${named} -> copy ${bound ? 'bound' : 'reduced'}`)
	})
	return lines.sort()
}

/** The attributes of a record, by name. */
function attributesOf(
	record: { attributes: readonly { name: string; value: unknown }[] } | undefined,
): Map<string, string> {
	return new Map((record?.attributes ?? []).map(({ name, value }) => [name, String(value)]))
}
