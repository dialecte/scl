import ds1DroppingThePtrc1EntryFixed from '../../update/transaction/fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-fix-allowing-2-lgos.xml?raw'
import lgos1BehValueAllowing1LgosTypeWithGoCBRef from '../../update/transaction/fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-1-lgos-its-lgos-type-holding-go-cb-ref.xml?raw'
import xcbrRenamedSameContent from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-renamed-same-content.xml?raw'
import droppingTrip1AndTrip2 from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-and-trip2-inputs.xml?raw'
import droppingTrip1 from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input.xml?raw'
import projectMappingData from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import projectNorthTwoInputs from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-two-inputs-on-sub2-gcb1.xml?raw'
import projectNorth from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it.xml?raw'
import projectWestLgos2SupervisingGcb1 from '../../update/transaction/fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries-its-own-lgos2-supervising-gcb1.xml?raw'
import projectWest from '../../update/transaction/fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import { report } from '../report'

import { describe, expect } from 'vitest'

import { templateBaseUpdate } from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads, countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }
const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }
const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

// Listing what an IED update loses reads a fixed number of times on the project, whatever the number of inputs: nothing
// when nothing ends or is refused; the IED section (2 calls of the query) and, when an input or a control block ends,
// the supervisions (3 calls of its store, batched); the supervision values of the refused logical nodes (1 call). The
// counts of the one report on main, before the listing, are written beside each: `own` counts the query's own methods,
// `document` those and the calls of its store.
describe('query.lifecycle.report - the reads the listing of what an IED update loses adds', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		ied: Scl.Ref<'IED'>
		expected: { own: number; document: number }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the XCBR type renamed with the same content, nothing removed → the counts on main less 2, own and in all, nothing read as deleted':
			{
				// the newer file renames the XCBR type, its content the same: nothing of the project is removed. 25 and 76 on
				// main: the entries and the inputs are no longer read, nothing being read as deleted
				sourceXml: xcbrRenamedSameContent,
				targetXml: projectMappingData,
				ied: Q1_P3,
				// +3 own, +3 in all: the connection classification of the update (project subnetworks, connections and access points read once)
				expected: { own: 26, document: 77 },
			},
		'a data set the device fixes dropping an entry, no input and no supervision refused → the counts on main less 2, own and in all, nothing read as deleted':
			{
				// the device fixes its data sets and its DS1 no longer holds the PTRC1 entry. 76 and 195 on main: the entries
				// and the inputs are no longer read, nothing being read as deleted
				sourceXml: ds1DroppingThePtrc1EntryFixed,
				targetXml: projectWest,
				ied: BAY1_P1,
				// +3 own, +3 in all: the connection classification of the update (project subnetworks, connections and access points read once); +5 in all: the one diff of the connection the project holds, listed where it is written
				// -3 in all: the placement no longer reads inside a connection the project holds, its one writer the held pour
				expected: { own: 77, document: 198 },
			},
		'Trip1 bound and dropped → the counts on main plus 2 own and 5 in all': {
			// 63 and 131 on main
			sourceXml: droppingTrip1,
			targetXml: projectNorth,
			ied: Q1_P4,
			// +3 own, +3 in all: the connection classification of the update (project subnetworks, connections and access points read once)
			expected: { own: 68, document: 139 },
		},
		'Trip1 and Trip2 bound and dropped → the same added counts as for one': {
			// 101 and 168 on main
			sourceXml: droppingTrip1AndTrip2,
			targetXml: projectNorthTwoInputs,
			ied: Q1_P4,
			// +3 own, +3 in all: the connection classification of the update (project subnetworks, connections and access points read once)
			expected: { own: 106, document: 176 },
		},
		'the project s own LGOS2 refused, nothing ending → the counts on main plus 1, own and in all, 2 reads gone as nothing is read as deleted':
			{
				// 84 and 216 on main: the IED section for the removed logical node, then its supervision value (3 more); the
				// entries and the inputs no longer read, nothing being read as deleted (2 fewer)
				sourceXml: lgos1BehValueAllowing1LgosTypeWithGoCBRef,
				targetXml: projectWestLgos2SupervisingGcb1,
				ied: BAY1_P1,
				// +3 own, +3 in all: the connection classification of the update (project subnetworks, connections and access points read once); +5 in all: the one diff of the connection the project holds, listed where it is written
				// -3 in all: the placement no longer reads inside a connection the project holds, its one writer the held pour
				expected: { own: 88, document: 222 },
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: testCase.ied,
		})
		// one report, counted twice: its own reads, and those with the reads of its query's any
		const all = countDocumentQueryReads(target.query)
		const own = countQueryReads(all.query)
		await report(own.query, lifecycle)
		expect({ own: own.reads.length, document: all.calls().length }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
