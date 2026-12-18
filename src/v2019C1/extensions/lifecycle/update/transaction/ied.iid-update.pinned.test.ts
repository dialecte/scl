import icdOfAnotherDevice from './fixtures/iid-update/icd-of-another-device.xml?raw'
import iidGainingPtoc2 from './fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import isdOfAnotherFile from './fixtures/iid-update/isd-of-another-file.xml?raw'
import projectEmpty from './fixtures/iid-update/project-empty.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** What a call is refused with: the error's key and meta; `undefined` when it runs. */
type Told = { key: string; meta: unknown } | undefined

type RefusedCase = SclTest.BaseXmlTestCase & {
	/** The open document the update runs on: its file, imported under its name. */
	open?: { xml: string; fileName: string }
	expected: unknown
}

const IID_FILE_UUID = 'a5000000-0000-4000-8000-000000000001'

// What an IID's IED already gets at base, whatever the update from an IID adds.
describe('an IID of an IED the project holds, placed without the IED it updates', () => {
	const testCases: SclTest.TestCases = {
		'P1 s IID placed without a targetInstance in North holding P1 s uuid → refused already-in-project, option scenario, value fork, nothing written':
			{
				// North holds P1 (d5000000-...-0001), the uuid the IID's IED carries
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				expectedQueries: ['/default:SCL[count(default:IED)=3][count(default:IED[@name="P1"])=1]'],
				unexpectedQueries: ['//default:IED[@name="P1"]//default:LN[@lnClass="PTOC"][@inst="2"]'],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const reported = await toldBy(
			target.query.lifecycle.report({ verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor }),
		)
		const updated = await toldBy(
			target.transaction(async function placeTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef: ref,
					anchor,
					fileType: 'IID',
					scenario: 'fork',
				})
			}),
		)
		const alreadyInProject = {
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'scenario', value: 'fork', reason: 'already-in-project' },
		}
		expect({ reported, updated }).toEqual({ reported: alreadyInProject, updated: alreadyInProject })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('query.lifecycle.scenarioOf.ied - an IID placed without the IED it updates', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'P1 s IID without a targetInstance on an empty project → fork, no correlation': {
			sourceXml: iidGainingPtoc2,
			targetXml: projectEmpty,
			expected: { scenario: 'fork', sameFile: false },
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const ref = await onlyIed({ sourceQuery })
		const answer = await target.query.lifecycle.scenarioOf.ied({ sourceQuery, ref })
		expect(answer).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An open ICD or ISD is no project: the fork's version check reads the other file as it does for any file.
describe('an update from an IID on an open ICD or ISD, refused by the version check of a fork', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'P1 s IID with targetInstance P1 on an open ICD of an edition before the file uuid and of another device, through scenarioOf and report → refused NOT_A_VERSION_OF_FILE other-device':
			{
				// the ICD's IED is made by OTHER, type P1; the IID's by ACME, type P1
				sourceXml: iidGainingPtoc2,
				open: { xml: icdOfAnotherDevice, fileName: 'OTHER.icd' },
				expected: {
					key: 'NOT_A_VERSION_OF_FILE',
					meta: {
						reason: 'other-device',
						manufacturer: 'OTHER',
						type: 'P1',
						otherManufacturer: 'ACME',
						otherType: 'P1',
					},
				},
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const { open, sourceQuery, ref, targetInstance, anchor } = await openUpdate({
			project,
			testCase,
		})
		const answer = await open.query.lifecycle.scenarioOf.ied({ sourceQuery, ref, targetInstance })
		const reported = await toldBy(
			open.query.lifecycle.report({
				verb: 'ied',
				scenario: 'fork',
				sourceQuery,
				ref,
				anchor,
				targetInstance,
			}),
		)
		const answered =
			'refused' in answer ? { key: answer.refused.code, meta: answer.refused.meta } : answer
		expect({ answered, reported }).toEqual({
			answered: testCase.expected,
			reported: testCase.expected,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('report and update.ied - an update from an IID as a fork on an open ISD of another file', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'report and apply of P1 s IID as a fork with targetInstance P1 on an open ISD of another file → refused NOT_A_VERSION_OF_FILE other-file, nothing written':
			{
				// the ISD's Header names b5000000-...-0001, the IID's a5000000-...-0001
				sourceXml: iidGainingPtoc2,
				open: { xml: isdOfAnotherFile, fileName: 'P1.isd' },
				expected: {
					key: 'NOT_A_VERSION_OF_FILE',
					meta: {
						reason: 'other-file',
						fileUuid: 'b5000000-0000-4000-8000-000000000001',
						otherFileUuid: IID_FILE_UUID,
					},
				},
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const { open, sourceQuery, ref, targetInstance, anchor } = await openUpdate({
			project,
			testCase,
		})
		const reported = await toldBy(
			open.query.lifecycle.report({
				verb: 'ied',
				scenario: 'fork',
				sourceQuery,
				ref,
				anchor,
				targetInstance,
			}),
		)
		// the apply's recipe for an IED update
		const updated = await toldBy(
			open.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef: ref,
					anchor,
					fileType: 'IID',
					scenario: 'fork',
					targetInstance,
				})
			}),
		)
		expect({ reported, updated }).toEqual({
			reported: testCase.expected,
			updated: testCase.expected,
		})
		const logicalNodes = await open.query.getRecordsByTagName('LN')
		expect(logicalNodes).toHaveLength(1)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** What a call tells: the key and meta of its error, `undefined` when it runs. */
async function toldBy(call: Promise<unknown>): Promise<Told> {
	return call.then(
		() => undefined,
		(error: unknown) => {
			const refusal = toDialecteError(error)
			if (!refusal) throw error
			return { key: refusal.key, meta: refusal.meta }
		},
	)
}

/** The open document of the case and the IID, each imported under its name, with what an update of its IED is asked with. */
async function openUpdate(params: {
	project: SclTest.ActParams<RefusedCase>['project']
	testCase: RefusedCase
}) {
	const { project, testCase } = params
	if (!testCase.open) throw new Error('open document required')
	const opened = await project.importFile(
		new File([testCase.open.xml], testCase.open.fileName, { type: 'text/xml' }),
	)
	const open = project.openDocument(opened.documentId)
	const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery })
	const targetInstance = await onlyIedOf({ query: open.query })
	const anchor = await projectRoot(open.query)
	return { open, sourceQuery, ref, targetInstance, anchor }
}

/** The only IED of a document. */
async function onlyIedOf(params: { query: Core.Query<Config> }): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.getRecordsByTagName('IED')
	if (!ied) throw new Error('the document holds no IED')
	return { tagName: 'IED', id: ied.id }
}
