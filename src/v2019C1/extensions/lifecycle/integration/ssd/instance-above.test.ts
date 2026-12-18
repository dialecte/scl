import { runStartedUpdate } from './__tests__/instance-above.helpers'
import projectChain from './fixtures/instance-above-project-chain.xml?raw'
import projectPair from './fixtures/instance-above-project-pair.xml?raw'
import projectSubstation from './fixtures/instance-above-project-substation.xml?raw'
import substation from './fixtures/instance-above-substation.xml?raw'
import chain from './fixtures/placed-twice-chain.xml?raw'
import linkedPair from './fixtures/placed-twice-linked-pair.xml?raw'
import project from './fixtures/placed-twice-project.xml?raw'
import unlinkedPair from './fixtures/placed-twice-unlinked-pair.xml?raw'
import pairRevisionTwo from './fixtures/start-below-frame-pair-revision-two.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { InstanceAboveCase, Named } from './__tests__/instance-above.helpers'
import type { SclTest } from '@/v2019C1/test'

const projectSubstationOne: Named = { tagName: 'Substation', name: 'S1' }
const projectLevel: Named = { tagName: 'VoltageLevel', name: 'V1' }
const templateSubstation: Named = { tagName: 'Substation', name: 'SUB' }
const scaffolding: Named = { tagName: 'Substation', name: 'TEMPLATE' }
const bayOne: Named = { tagName: 'Bay', name: 'B1' }
const bayTwo: Named = { tagName: 'Bay', name: 'B2' }
const bayThree: Named = { tagName: 'Bay', name: 'B3' }

const REVISION_TWO = '//default:Header/default:SourceFiles/default:SclFileReference[@revision="2"]'

// A start on a bay of a placement that holds no function of the template is refused as before, and the refusal now
// names the project element the placement sits on: the level, or the substation when the whole substation was placed.
describe('update.ssd - a refusal and a warning name the instance above the start', () => {
	const testCases: SclTest.TestCases<InstanceAboveCase> = {
		'an equipment-only bay inside a placed substation: refused, the substation named': {
			sourceXml: substation,
			targetXml: projectSubstation,
			start: bayOne,
			refusedAbove: projectSubstationOne,
			expectedQueries: [
				'//default:Substation[@name="S1"]/default:VoltageLevel/default:Bay[@name="B1"]',
			],
		},
		'an equipment-only bay of a pair: refused, the level named': {
			sourceXml: linkedPair,
			targetXml: projectPair,
			start: bayTwo,
			refusedAbove: projectLevel,
			expectedQueries: ['//default:Bay[@name="B2"]/default:ConductingEquipment[@name="QA1"]'],
		},
		'an equipment-only bay of a chain of three bays: refused, the level named': {
			sourceXml: chain,
			targetXml: projectChain,
			start: bayThree,
			refusedAbove: projectLevel,
			expectedQueries: ['//default:Bay[@name="B3"]/default:ConductingEquipment[@name="QA1"]'],
		},
		'a bay holding a function in the same substation: accepted, the substation told of': {
			sourceXml: substation,
			targetXml: projectSubstation,
			start: bayTwo,
			warnings: [{ template: templateSubstation, instanceAbove: projectSubstationOne }],
			expectedQueries: ['//default:Bay[@name="B2"]/default:Function[@name="F2"]'],
		},
		'a fork from a bay with nothing to write: the Header lists the revision, no warning': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: pairRevisionTwo,
			placed: { named: scaffolding, at: projectLevel, scenario: 'fork' },
			scenario: 'fork',
			start: bayOne,
			expectedQueries: [REVISION_TWO],
		},
	}

	async function act({
		testCase,
		source,
		target,
		project: sclProject,
	}: SclTest.ActParams<InstanceAboveCase>): Promise<SclTest.ActResult> {
		const { outcome, expected } = await runStartedUpdate({
			testCase,
			parts: { source, target, project: sclProject },
		})
		expect(outcome).toEqual(expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
