import {
	placeThenUpdateFromStart,
	belowFrameWarningsOf,
} from './__tests__/start-below-frame.helpers'
import project from './fixtures/placed-twice-project.xml?raw'
import unlinkedPairDescribed from './fixtures/placed-twice-unlinked-pair-described.xml?raw'
import unlinkedPair from './fixtures/placed-twice-unlinked-pair.xml?raw'
import levelsDescribed from './fixtures/start-below-frame-levels-described.xml?raw'
import levels from './fixtures/start-below-frame-levels.xml?raw'
import pairRevisionTwo from './fixtures/start-below-frame-pair-revision-two.xml?raw'
import pairSwapped from './fixtures/start-below-frame-pair-swapped.xml?raw'
import projectSubstationXml from './fixtures/start-below-frame-project-substation.xml?raw'
import singleBayDescribed from './fixtures/start-below-frame-single-bay-described.xml?raw'
import singleBay from './fixtures/start-below-frame-single-bay.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { BelowFrameCase, Named } from './__tests__/start-below-frame.helpers'
import type { SclTest } from '@/v2019C1/test'

const scaffolding: Named = { tagName: 'Substation', name: 'TEMPLATE' }
const templateLevel: Named = { tagName: 'VoltageLevel', name: 'TEMPLATE' }
const levelOne: Named = { tagName: 'VoltageLevel', name: 'V1' }
const bayOne: Named = { tagName: 'Bay', name: 'B1' }
const projectLevel: Named = { tagName: 'VoltageLevel', name: 'V1' }
const REVISION_ONE = '//default:Header/default:SourceFiles/default:SclFileReference[@revision="1"]'
const REVISION_TWO = '//default:Header/default:SourceFiles/default:SclFileReference[@revision="2"]'
const projectSubstation: Named = { tagName: 'Substation', name: 'S1' }

// A template update started from one bay of what a placement made: the bay's functions are still compared, and the
// report tells of the level above, which the start left out. A template of one unit is no such case.
describe('update.ssd - a start below the level of the placement', () => {
	const testCases: SclTest.TestCases<BelowFrameCase> = {
		'a pair with functions placed once, updated from one of its bays: the functions of that bay written, the template level and the project level told of':
			{
				sourceXml: unlinkedPair,
				targetXml: project,
				newerXml: unlinkedPairDescribed,
				placed: scaffolding,
				placedAt: projectLevel,
				start: bayOne,
				warnings: [{ template: templateLevel, instanceAbove: projectLevel }],
				expectedQueries: ['//default:Function[@name="F1"][@desc="rev2"]'],
				unexpectedQueries: [
					'//default:Bay[@desc="rev2"]',
					'//default:Function[@name="F2"][@desc="rev2"]',
				],
			},
		'a level of linked bays placed once as one unit, updated from one of its bays: the level of the unit and the project level told of':
			{
				sourceXml: levels,
				targetXml: projectSubstationXml,
				newerXml: levelsDescribed,
				placed: levelOne,
				placedAt: projectSubstation,
				updateRef: levelOne,
				start: bayOne,
				warnings: [{ template: levelOne, instanceAbove: projectLevel }],
				expectedQueries: ['//default:Bay[@name="B1"]'],
				unexpectedQueries: ['//default:*[@desc="rev2"]'],
			},
		'a template of one bay placed once, updated from its bay: no warning': {
			sourceXml: singleBay,
			targetXml: project,
			newerXml: singleBayDescribed,
			placed: scaffolding,
			placedAt: projectLevel,
			start: bayOne,
			warnings: [],
			expectedQueries: ['//default:Function[@name="F1"][@desc="rev2"]'],
		},
		'… the update naming the scaffolding of that template: no warning either': {
			sourceXml: singleBay,
			targetXml: project,
			newerXml: singleBayDescribed,
			placed: scaffolding,
			placedAt: projectLevel,
			updateRef: scaffolding,
			start: bayOne,
			warnings: [],
			expectedQueries: ['//default:Function[@name="F1"][@desc="rev2"]'],
		},
		'a function gained and a function dropped by the revision, updated from one bay of the pair: the template level told of, nothing written':
			{
				sourceXml: unlinkedPair,
				targetXml: project,
				newerXml: pairSwapped,
				placed: scaffolding,
				placedAt: projectLevel,
				start: bayOne,
				warnings: [{ template: templateLevel, instanceAbove: projectLevel }],
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@name="F1"]', REVISION_ONE],
				unexpectedQueries: ['//default:Function[@name="F3"]', REVISION_TWO],
			},
		'a revision with nothing changed, updated from one bay of the pair: the template level told of, nothing written, no Header entry':
			{
				sourceXml: unlinkedPair,
				targetXml: project,
				newerXml: pairRevisionTwo,
				placed: scaffolding,
				placedAt: projectLevel,
				start: bayOne,
				warnings: [{ template: templateLevel, instanceAbove: projectLevel }],
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@name="F1"]', REVISION_ONE],
				unexpectedQueries: [REVISION_TWO],
			},
		'a function of the start bay changed, updated from that bay: the Header lists the revision as before, the template level told of':
			{
				sourceXml: unlinkedPair,
				targetXml: project,
				newerXml: unlinkedPairDescribed,
				placed: scaffolding,
				placedAt: projectLevel,
				start: bayOne,
				warnings: [{ template: templateLevel, instanceAbove: projectLevel }],
				expectedQueries: [
					'//default:Function[@name="F1"][@desc="rev2"]',
					REVISION_ONE,
					REVISION_TWO,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
		project: sclProject,
	}: SclTest.ActParams<BelowFrameCase>): Promise<SclTest.ActResult> {
		const { report, expectedWarnings } = await placeThenUpdateFromStart({
			testCase,
			parts: { source, target, project: sclProject },
		})
		expect(belowFrameWarningsOf(report)).toEqual(expectedWarnings)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
