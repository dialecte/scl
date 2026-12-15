import isdTemplate from '../integration/ied/fixtures/isd-template-of-a-bay-controller.xml?raw'
import projectSouth from '../integration/ied/fixtures/project-south-with-relay-r1-and-bay-q01-to-place-into.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	IedCollisions,
	LifecycleApplyParams,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

type ReportTwiceCase = SclTest.BaseXmlTestCase & {
	collisions?: IedCollisions
	/** The refusal the second apply ends with. Absent: it writes. */
	expectedRefusal?: { key: string; meta: Record<string, unknown> }
}

// One placement report made with the instantiate scenario places a new IED each time it is applied.
describe('tx.lifecycle.apply - one instantiate report applied twice', () => {
	const testCases: SclTest.TestCases<ReportTwiceCase> = {
		// isdTemplate: an ISD whose IED is named SPECIFICATION; projectSouth holds no IED of that name
		'an instantiate report applied again, default collisions → a second IED named SPECIFICATION_1':
			{
				sourceXml: isdTemplate,
				targetXml: projectSouth,
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]/default:IED[@name="SPECIFICATION"]',
					'/default:SCL/default:IED[@name="SPECIFICATION_1"]',
				],
			},
		// isdTemplate: an ISD whose IED is named SPECIFICATION; projectSouth holds no IED of that name
		'an instantiate report applied again, collisions refuse → refused IED_NAME_TAKEN, nothing staged':
			{
				sourceXml: isdTemplate,
				targetXml: projectSouth,
				collisions: 'refuse',
				expectedRefusal: { key: 'IED_NAME_TAKEN', meta: { name: 'SPECIFICATION' } },
				expectedQueries: ['/default:SCL[count(default:IED)=2]/default:IED[@name="SPECIFICATION"]'],
				unexpectedQueries: ['//default:IED[@name="SPECIFICATION_1"]'],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<ReportTwiceCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: 'BCU_Template.isd',
		})
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			scenario: 'instantiate',
			collisions: testCase.collisions,
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const [iedGroup] = report.instances.flatMap((instance) => instance.groups)
		const resolution = {
			decisions: new Map(iedGroup ? [[iedGroup.id, { action: 'accept' } as const]] : []),
		}
		await applyReport({ target, params: { ...lifecycle, report, resolution } })
		const refusal = await applyReport({
			target,
			params: { ...lifecycle, report, resolution },
		}).then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual(testCase.expectedRefusal)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** One apply of the report, in its own transaction. */
async function applyReport({
	target,
	params,
}: {
	target: NonNullable<SclTest.ActParams<ReportTwiceCase>['target']>
	params: LifecycleApplyParams
}): Promise<void> {
	await target.transaction(async function applyIed(tx) {
		await tx.lifecycle.apply(params)
	})
}
