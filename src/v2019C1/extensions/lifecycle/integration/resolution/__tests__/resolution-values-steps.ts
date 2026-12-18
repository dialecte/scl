import { toDialecteError } from '@dialecte/core'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import {
	ALL_XMLNS_NAMESPACES,
	createSclTestProject,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
} from '@/v2019C1/test'

import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

export const ANCHOR = { tagName: 'VoltageLevel', id: 'project-voltage-level' } as const
export const SOURCE_BAY = { tagName: 'Bay', id: 'bay-1' } as const

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Header id="project" uuid="project-file-uuid" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level"/>
		</Substation>
	</SCL>
`

/** The one-bay template file, first revision. */
const templateRevision1 = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="tpl" uuid="tpl-file-uuid" version="1" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" ${id}="bay-1"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** The second revision: the bay gains a description. */
const templateRevision2 = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="tpl" uuid="tpl-file-uuid" version="1" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" desc="rev2" ${id}="bay-1"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** The text the second revision gives the bay: an update that accepts its one group writes it. */
export const UPDATED_DESC = 'rev2'

/**
 * A project holding the bay of the template's first revision, placed through the public surface, and the update from
 * the second revision reported: what a consumer holds when it decides the update's groups.
 */
export async function placedThenUpdated() {
	const { project, source, target } = await createSclTestProject({
		sourceXml: templateRevision1,
		targetXml: projectXml,
	})
	if (!target) throw new Error('target required')
	const document = target.document
	const place = {
		verb: 'ssd',
		sourceQuery: source.document.query,
		ref: SOURCE_BAY,
		anchor: ANCHOR,
		scenario: 'instantiate',
	} as const
	const placed = await document.query.lifecycle.report(place)
	await document.transaction((tx) =>
		tx.lifecycle.apply({ ...place, report: placed, resolution: { decisions: new Map() } }),
	)
	const next = await openSclDocument({
		project,
		xml: templateRevision2,
		label: 'second revision',
	})
	const update = {
		verb: 'ssd',
		sourceQuery: next.query,
		ref: SOURCE_BAY,
		anchor: ANCHOR,
		scenario: 'template',
		targetInstance: ANCHOR,
	} as const
	const report = await document.query.lifecycle.report(update)
	return {
		document,
		update,
		report,
		groupIds: allGroups(report).map((group) => group.id),
		bayDesc: async () => {
			const [bay] = await document.query.any.findByAttributes({ tagName: 'Bay', attributes: {} })
			return readAttribute({ record: bay, name: 'desc', defaults: 'none' })
		},
	}
}

/** What a refusal carries, as a consumer reads it: its key and its meta. */
export type Refusal = { key?: string; meta?: Record<string, unknown> }

/** The refusal a thrown error carries. */
export function refusalOf(error: unknown): Refusal {
	const refusal = toDialecteError(error) as Refusal | undefined
	return { key: refusal?.key, meta: refusal?.meta }
}

/** The refusal a call ends in; none (an empty refusal) when it resolves. */
export function refusalFrom(call: Promise<unknown>): Promise<Refusal> {
	return call.then(
		() => ({}),
		(error: unknown) => refusalOf(error),
	)
}

/** A resolution a consumer could write without the compiler: the one place an invalid value is typed as valid. */
export function invalidResolution(resolution: unknown): Resolution {
	return resolution as Resolution
}
