import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'

import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { Opened } from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps.types'
import type * as Core from '@dialecte/core'

// The steps the tests of an ICD placed with no scenario share: place, the IED verb's target, the project's IEDs and an
// IED's elements.

/** Import a source ICD and place its IED with report and apply under the scenario given. */
export async function place(params: { opened: Opened; xml: string; scenario: LifecycleScenario }) {
	const { opened, xml, scenario } = params
	const sourceQuery = await importSource({ project: opened.project, xml, fileName: 'P1.icd' })
	const lifecycle = { ...(await lifecycleOf({ opened, sourceQuery })), scenario }
	const report = await opened.source.document.query.lifecycle.report(lifecycle)
	await opened.source.document.transaction(async function placeIcd(tx) {
		await tx.lifecycle.apply({ ...lifecycle, report })
	})
}

/** The IED verb's target for a source's only IED, under the project root, no scenario. */
export async function lifecycleOf(params: { opened: Opened; sourceQuery: Core.Query<Config> }) {
	const { opened, sourceQuery } = params
	return {
		verb: 'ied',
		sourceQuery,
		ref: await onlyIed({ sourceQuery }),
		anchor: await projectRoot(opened.source.document.query),
	} as const
}

/** The project's IEDs, in the order the project holds them. */
export async function iedsOf(params: { opened: Opened }) {
	const root = await params.opened.source.document.query.getRoot()
	const tree = await params.opened.source.document.query.getTree({ tagName: 'SCL', id: root.id })
	const order = (tree?.tree ?? []).map((child) => child.id)
	const ieds = await params.opened.source.document.query.getRecordsByTagName('IED')
	return ieds.toSorted((one, other) => order.indexOf(one.id) - order.indexOf(other.id))
}

/** Every element under an IED: its record id, tag and attributes, in document order. */
export async function treeOf(params: { opened: Opened; ied: Scl.Ref<'IED'> }) {
	const tree = await params.opened.source.document.query.getTree(params.ied)
	if (!tree) throw new Error('no IED tree')
	const flat: { id: string; tagName: string; attributes: unknown }[] = []
	function walk(node: { id: string; tagName: string; attributes: unknown; tree: unknown[] }) {
		flat.push({ id: node.id, tagName: node.tagName, attributes: node.attributes })
		for (const child of node.tree) walk(child as typeof node)
	}
	walk(tree as never)
	return flat
}
