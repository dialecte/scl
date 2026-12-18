import { findByName, listGroups, reportAndApply } from '../integration-helpers'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type Named = { tagName: TopologyStructuralTag; name: string }

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The next revision of the template. */
	newerXml: string
	/** What is placed first, one placement each: the element of the template named. */
	places: Named[]
	/** The element of the project the update starts from; none: the update names no element of the project. */
	start?: Named
	/** The element of the template the update names; none: the template's scope as the file gives it. */
	updateRef?: Named
	/** The groups of the update's report, `<change> <tag>`, sorted. */
	expectedGroups: string[]
}

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Header id="project" uuid="project-file-uuid" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level"/>
		</Substation>
	</SCL>
`

/** Two bays with nothing between them, one function each. */
const revisionOneXml = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="pair" uuid="pair-file-uuid" version="1" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" ${id}="bay-1">
					<Function name="F1" uuid="f1-uuid" ${id}="function-1"/>
				</Bay>
				<Bay name="B2" uuid="b2-uuid" ${id}="bay-2">
					<Function name="F2" uuid="f2-uuid" ${id}="function-2"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** The second revision describes both bays and both functions. */
const revisionTwoChangedXml = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="pair" uuid="pair-file-uuid" version="1" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" desc="rev2" ${id}="bay-1">
					<Function name="F1" uuid="f1-uuid" desc="rev2" ${id}="function-1"/>
				</Bay>
				<Bay name="B2" uuid="b2-uuid" desc="rev2" ${id}="bay-2">
					<Function name="F2" uuid="f2-uuid" desc="rev2" ${id}="function-2"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** The second revision changes nothing of the first. */
const revisionTwoSameXml = revisionOneXml.replace('revision="1"', 'revision="2"')

const scaffolding: Named = { tagName: 'VoltageLevel', name: 'TEMPLATE' }
const bayOne: Named = { tagName: 'Bay', name: 'B1' }
const bayTwo: Named = { tagName: 'Bay', name: 'B2' }
const projectLevel: Named = { tagName: 'VoltageLevel', name: 'V1' }
const projectSubstation: Named = { tagName: 'Substation', name: 'S1' }

const BOTH_BAYS_COMPARED = [
	'modified Bay',
	'modified Bay',
	'modified Function',
	'modified Function',
]

// A template placed whole is compared whole: an update that names the level it was placed in, the substation or no
// element of the project compares every bay; one that names a bay compares that bay alone. A bay placed on its own,
// updated from its level, finds the sibling bay it never had as an addition.
describe('ssd: an update compares the whole template', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a pair of bays with nothing between them placed whole, updated from its level: both bays compared':
			{
				sourceXml: revisionOneXml,
				targetXml: projectXml,
				newerXml: revisionTwoChangedXml,
				places: [scaffolding],
				start: projectLevel,
				expectedGroups: BOTH_BAYS_COMPARED,
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]/default:Function[@name="F1"][@desc="rev2"]',
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@desc="rev2"]/default:Function[@name="F2"][@desc="rev2"]',
				],
			},
		'… updated from its substation: both bays compared': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoChangedXml,
			places: [scaffolding],
			start: projectSubstation,
			expectedGroups: BOTH_BAYS_COMPARED,
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]/default:Function[@name="F1"][@desc="rev2"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@desc="rev2"]/default:Function[@name="F2"][@desc="rev2"]',
			],
		},
		'… updated with no element of the project named: both bays compared': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoChangedXml,
			places: [scaffolding],
			expectedGroups: BOTH_BAYS_COMPARED,
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]/default:Function[@name="F1"][@desc="rev2"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@desc="rev2"]/default:Function[@name="F2"][@desc="rev2"]',
			],
		},
		'… updated from one bay: that bay alone compared': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoChangedXml,
			places: [scaffolding],
			start: bayOne,
			updateRef: bayOne,
			expectedGroups: ['modified Bay', 'modified Function'],
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]/default:Function[@name="F1"][@desc="rev2"]',
			],
			unexpectedQueries: ['//default:Bay[@name="B2"][@desc="rev2"]'],
		},
		'… with nothing changed, updated from its level: no group': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoSameXml,
			places: [scaffolding],
			start: projectLevel,
			expectedGroups: [],
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]/default:Function[@name="F1"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"]/default:Function[@name="F2"]',
			],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… with nothing changed, updated with no element of the project named: no group': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoSameXml,
			places: [scaffolding],
			expectedGroups: [],
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]/default:Function[@name="F1"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"]/default:Function[@name="F2"]',
			],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… with nothing changed, updated from one bay: no group': {
			sourceXml: revisionOneXml,
			targetXml: projectXml,
			newerXml: revisionTwoSameXml,
			places: [scaffolding],
			start: bayOne,
			updateRef: bayOne,
			expectedGroups: [],
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]/default:Function[@name="F1"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"]/default:Function[@name="F2"]',
			],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'a bay placed alone by its name, updated from its level: the sibling bay and its function are added':
			{
				sourceXml: revisionOneXml,
				targetXml: projectXml,
				newerXml: revisionTwoSameXml,
				places: [bayOne],
				start: projectLevel,
				expectedGroups: ['added Bay', 'added Function'],
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@templateUuid="b2-uuid"]/default:Function[@name="F2"]',
				],
			},
		'two bays placed one after the other by their names, updated whole: nothing added, nothing removed':
			{
				sourceXml: revisionOneXml,
				targetXml: projectXml,
				newerXml: revisionTwoSameXml,
				places: [bayOne, bayTwo],
				start: projectLevel,
				expectedGroups: [],
				expectedQueries: [
					'/default:SCL/default:Substation[@name="S1"]/default:VoltageLevel[@name="V1"][count(default:Bay)=2]',
				],
				unexpectedQueries: ['//default:VoltageLevel[2]'],
			},
	}

	async function act({
		testCase,
		source,
		target,
		project,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const anchor = await findByName(target.query, projectLevel)
		const outcome = await updateGroups({ testCase, source, target, project, anchor }).then(
			(groups) => ({ groups, refusal: undefined }),
			(error: unknown) => ({ groups: undefined, refusal: toDialecteError(error)?.key }),
		)
		expect(outcome.refusal).toBeUndefined()
		expect(outcome.groups).toEqual(testCase.expectedGroups)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Place what the case places, then report the update of the next revision and apply it: the groups reported. */
async function updateGroups(params: {
	testCase: TestCase
	source: SclTest.ActParams<TestCase>['source']
	target: NonNullable<SclTest.ActParams<TestCase>['target']>
	project: SclTest.ActParams<TestCase>['project']
	anchor: Scl.Ref<Scl.ElementsOf>
}): Promise<string[]> {
	const { testCase, source, target, project, anchor } = params
	for (const placed of testCase.places) {
		const ref = await findByName(source.query, placed)
		// dialecte-allow act-repeats-call: some cases place several elements one after the other, the update follows them
		await reportAndApply({
			document: target,
			lifecycle: { verb: 'ssd', sourceQuery: source.query, ref, anchor, scenario: 'instantiate' },
		})
	}
	const newer = await openSclDocument({ project, xml: testCase.newerXml, label: 'next revision' })
	const found = await newer.query.lifecycle.sourceRoot.ssd()
	if (!testCase.updateRef && found.kind !== 'found')
		throw new Error('the next revision holds no scope')
	const updateRef = testCase.updateRef
		? await findByName(newer.query, testCase.updateRef)
		: found.kind === 'found'
			? found.ref
			: undefined
	if (!updateRef) throw new Error('the update names no element of the template')
	const targetInstance = testCase.start ? await findByName(target.query, testCase.start) : undefined
	const { report } = await reportAndApply({
		document: target,
		lifecycle: {
			verb: 'ssd',
			sourceQuery: newer.query,
			ref: updateRef,
			anchor,
			scenario: 'template',
			...(targetInstance ? { targetInstance } : {}),
		},
	})
	return listGroups(report)
}
