import iidBound from './fixtures/iid-p1-bound-to-q-of-the-project-and-to-x-of-another.xml?raw'
import iidReadingItself from './fixtures/iid-p1-reading-its-own-logical-node-by-uuid.xml?raw'
import iidFullOwnedByP from './fixtures/iid-p1-with-the-full-right-owned-by-the-project-p.xml?raw'
import projectEmpty from './fixtures/project-p-empty.xml?raw'
import projectWithAnotherP1 from './fixtures/project-p-holding-another-p1.xml?raw'
import projectWithIidUuidAsP1 from './fixtures/project-p-holding-the-iid-ied-uuid-as-another-p1.xml?raw'
import projectWithIidSubNetworkUuid from './fixtures/project-p-whose-z-holds-the-uuid-of-the-iid-subnetwork.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const IID_FILE_NAME = 'P1.iid'

type InstantiateCase = SclTest.BaseXmlTestCase & {
	/** The name the consumer chose for the IED (its own, unless the case says otherwise). */
	chosenName: string
	expectedRefusal?: { key: string; meta: Record<string, unknown> }
}

// `instantiate.ied` places an IID's IED as a fork, checking what the project holds by uuid before its name, nothing
// written when it refuses: the IED's uuid, or one of what it places with it (a subnetwork it adds); a chosen name the
// project holds refused. An input of the IED naming its own logical node, relative to it or by its name, and by that
// logical node's uuid, stays bound.
describe('tx.lifecycle.instantiate.ied - the IED of an IID, what the project holds checked first', () => {
	const testCases: SclTest.TestCases<InstantiateCase> = {
		// iidFullOwnedByP: P1 (uuid a...0010); projectWithIidUuidAsP1: P1 carrying that uuid
		'the project holds the IED uuid under the same name → refused already-in-project, nothing written':
			{
				sourceXml: iidFullOwnedByP,
				targetXml: projectWithIidUuidAsP1,
				chosenName: 'P1',
				expectedRefusal: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'scenario', value: 'fork', reason: 'already-in-project' },
				},
				expectedQueries: [
					'/default:SCL[count(default:IED)=1][not(default:IED/default:IEDSourceFiles)]',
				],
			},
		// iidBound: P1 on W1 (uuid a...0002); projectWithIidSubNetworkUuid: no Communication, Z's LN0 carrying W1's uuid
		'the project holds the uuid of the subnetwork the IID adds → refused, the held element named': {
			sourceXml: iidBound,
			targetXml: projectWithIidSubNetworkUuid,
			chosenName: 'P1',
			expectedRefusal: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: {
					option: 'scenario',
					value: 'fork',
					reason: 'already-in-project',
					held: { tagName: 'LN0', path: expect.any(String) },
				},
			},
			expectedQueries: ['/default:SCL[count(default:IED)=1][not(default:Communication)]'],
		},
		// iidFullOwnedByP: P1; projectWithAnotherP1: another P1 (uuids of its own)
		'P1 chosen where P1 is taken → refused IED_NAME_TAKEN, nothing written': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectWithAnotherP1,
			chosenName: 'P1',
			expectedRefusal: { key: 'IED_NAME_TAKEN', meta: { name: 'P1' } },
			expectedQueries: ['/default:SCL[count(default:IED)=1]'],
		},
		// iidReadingItself: P1's PTOC reads its own GGIO relative to the IED (@) and by its name, both by the GGIO's uuid
		'inputs naming its own logical node by uuid → both kept bound': {
			sourceXml: iidReadingItself,
			targetXml: projectEmpty,
			chosenName: 'P1',
			expectedQueries: [
				'//default:ExtRef[@intAddr="RelativeIn"][@iedName="@"][@lnUuid="a0000000-0000-4000-8000-000000000024"]',
				'//default:ExtRef[@intAddr="OwnNameIn"][@iedName="P1"][@lnUuid="a0000000-0000-4000-8000-000000000024"]',
			],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<InstantiateCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: IID_FILE_NAME,
		})
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const overrides = new Map([[iedRef.id, { name: testCase.chosenName }]])
		const refusal = await target
			.transaction(async function placeIid(tx) {
				await tx.lifecycle.instantiate.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: 'IID',
					scenario: 'fork',
					overrides,
				})
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual(testCase.expectedRefusal)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
