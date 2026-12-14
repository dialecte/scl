import droppingTrip1WithoutUuids from './fixtures/deleted-data-pairing/icd-p4-version-2-dropping-trip1-without-uuids.xml?raw'
import posWithoutQDataSetsFixed from './fixtures/deleted-data-pairing/icd-p4-version-2-pos-without-q-data-sets-fixed.xml?raw'
import projectNorth from './fixtures/deleted-data-pairing/project-north-with-q1-p4-and-sub1-subscribing-to-its-xcbr1-pos.xml?raw'

import { describe, expect } from 'vitest'

import {
	reportOrFail,
	templateBaseUpdate,
} from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LostEngineering } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }

type TestCase = SclTest.BaseXmlTestCase & {
	/** What the update loses, each as `<kind> <element id>[ <reason>]`. */
	lost: string[]
}

// Q1_P4 was placed from version 1 of its file; SUB1 subscribes to its XCBR1 Pos.stVal through GCB1. What the update
// loses restates the report: a newer file without uuids pairs with Q1_P4 by key and ends no subscription to data it
// keeps, and an entry a fixed data set drops while it names deleted data is listed once, under groups the report holds.
describe('query.lifecycle.report - what an IED update loses, the references to the data it deletes', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'the newer file without uuids dropping Trip1 → Trip1 dropped, no subscription of SUB1 lost': {
			// the version 2 file dropping Trip1, every uuid stripped: its elements pair with Q1_P4's by key
			sourceXml: droppingTrip1WithoutUuids,
			targetXml: projectNorth,
			lost: ['input-dropped trip1'],
		},
		'DS1 fixed by the device, its XCBR1 Pos type without q → one entry removed for Pos.q, data-set-fixed':
			{
				// the version 2 file keeping its uuids: its P4_DPC holds no q and the device fixes its data sets
				sourceXml: posWithoutQDataSetsFixed,
				targetXml: projectNorth,
				lost: ['entry-removed fcda-pos-q data-set-fixed'],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P4,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const ids = report.instances.flatMap((instance) => instance.groups).map((group) => group.id)
		const lost = report.implementationConflicts?.lost ?? []
		expect(lost.map(lostLine)).toEqual(testCase.lost)
		// every group a listing names is one group of the report, its id held once
		const named = lost.flatMap((item) => item.groupIds)
		expect(named.filter((id) => ids.filter((held) => held === id).length !== 1)).toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** What is lost, as a line: its kind, the element it names, and the reason of an entry. */
function lostLine(item: LostEngineering): string {
	switch (item.kind) {
		case 'input-dropped':
		case 'subscription-lost':
			return `${item.kind} ${item.input.id}`
		case 'entry-removed':
			return `${item.kind} ${item.entry.id} ${item.reason}`
		case 'supervision-removed':
			return `${item.kind} ${item.logicalNode.id}`
	}
}
