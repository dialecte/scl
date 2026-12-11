import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import {
	ALL_XMLNS_NAMESPACES,
	createSclTestProject,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const functionRef = { tagName: 'Function', id: 'function-source' } as Scl.Ref<'Function'>

const SOURCE = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="TEMPLATE" ${id}="source-bay">
					<Function name="Prot" desc="revision 2" uuid="function-uuid" ${id}="function-source"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const BASE = /* xml */ `
	<SCL ${ns} ${id}="base">
		<Substation name="TEMPLATE" ${id}="base-substation">
			<VoltageLevel name="TEMPLATE" ${id}="base-voltage-level">
				<Bay name="TEMPLATE" ${id}="base-bay">
					<Function name="Prot" desc="revision 1" uuid="function-uuid" ${id}="function-base"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const PROJECT = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level">
				<Bay name="B1" ${id}="project-bay"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

describe('tx.lifecycle.apply - a fork report made with its previous revision', () => {
	it('is refused when applied with another document as the previous revision', async () => {
		const { project, source, target } = await createSclTestProject({
			sourceXml: SOURCE,
			targetXml: PROJECT,
		})
		if (!target) throw new Error('target required')
		const base = await openSclDocument({
			project,
			xml: BASE,
			label: 'previous revision',
		})
		const sameFileLoadedAgain = await openSclDocument({
			project,
			xml: BASE,
			label: 'previous revision, loaded again',
		})
		const lifecycle: LifecycleTarget = {
			verb: 'fsd',
			sourceQuery: source.document.query,
			ref: functionRef,
			anchor: { tagName: 'Bay', id: 'project-bay' },
			scenario: 'fork',
			baseQuery: base.query,
		}
		const reported = await report(target.document.query, lifecycle)

		const refused = target.document.transaction(async function applyWithAnotherBase(tx) {
			await apply(tx, { ...lifecycle, baseQuery: sameFileLoadedAgain.query, report: reported })
		})
		const caught = await refused.catch((error: unknown) => error)
		const refusal = toDialecteError(caught)
		expect({ key: refusal?.key, field: refusal?.meta?.field }).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			field: 'base',
		})
	})
})
