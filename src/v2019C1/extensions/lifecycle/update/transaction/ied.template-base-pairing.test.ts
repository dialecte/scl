import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Allowing3 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2Lgos1BehAllowing2 from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-2-lgos.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestDs1ReCreated from './fixtures/project-west-with-bay1-p1-ds1-re-created.xml?raw'
import projectWestLgos1Sup from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

// Every group at its suggested action, the update of BAY1_P1 from the case's version of the file, given version 1 as its base.
async function actWithBase(
	params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
): Promise<SclTest.ActResult> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
		baseXml: baseP1,
		targetInstance: BAY1_P1,
	})
	const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: { decisions: atSuggestedAction(report) },
		})
	})
	return { assertOn: 'target' }
}

// Version 2 holds no uuid, BAY1_P1 was placed from version 1: the base is the version the project's lineage names, the
// key pass pairs it with version 2. The project's own LGOS2 gives way to the LGOS2 version 2 gains, as without a base.
describe('tx.lifecycle.apply - an IED update given its base, the project unchanged since the placement', () => {
	const testCases: SclTest.TestCases = {
		'version 2 without uuids, BAY1_P1 unchanged, version 1 as its base → PTOC1 added, PTRC1 removed, the lineage naming version 2, one connection':
			{
				// version 2 drops PTRC1, gains PTOC1, GGIO1 and LGOS2, changes both values of Q0XCBR1
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@uuid="b1000000-0000-4000-8000-000000000001"][@configVersion="2"][@templateUuid][not(@templateUuid="a2000000-0000-4000-8000-000000000001")]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="PTOC"][@inst="1"][@templateUuid]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@prefix="Q0"][@lnClass="XCBR"][@uuid="b1000000-0000-4000-8000-000000000007"]/default:DOI[@name="Pos"]/default:DAI[@name="fixed"][default:Val="2"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="BAY1_P1"])=1]/default:ConnectedAP[@iedName="BAY1_P1"]/default:Address/default:P[@type="IP"][.="10.0.1.1"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
		'version 2 gaining LGOS2, BAY1_P1 holding its own LGOS2, version 1 as its base → the project s LGOS renumbered LGOS3, version 2 s LGOS2 added under its own name':
			{
				// the project's LGOS2 (b1000000-...-000a) carries no templateUuid
				sourceXml: icdVersion2Allowing3,
				targetXml: projectWest,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="3"][@uuid="b1000000-0000-4000-8000-00000000000a"][not(@templateUuid)]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="2"][@templateUuid][not(@uuid="b1000000-0000-4000-8000-00000000000a")]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBase })
})

// BAY1_P1's LGOS1 is renamed by the project (prefix SUP): the key pass alone, without a base, finds version 2's LGOS1
// by no key; its lineage names version 1's LGOS1, which the key pass finds in version 2.
describe('tx.lifecycle.apply - a logical node the project renamed, a new version gaining a value in it', () => {
	const testCases: SclTest.TestCases = {
		'LGOS1 prefixed SUP by the project, version 2 giving LGOS1 a Beh value, version 1 as its base → the value added under that LGOS1, no logical node added or removed':
			{
				// only LGOS1 differs between version 1 and version 2: a Beh value
				sourceXml: icdVersion2Lgos1BehAllowing2,
				targetXml: projectWestLgos1Sup,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@uuid="b1000000-0000-4000-8000-000000000009"]/default:DOI[@name="Beh"]/default:DAI[@name="stVal"][default:Val="1"]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"][count(default:LN[@lnClass="LGOS"])=2]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"][count(default:LN[@lnClass="PTRC"])=1]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBase })
})

// The Implementation Manager re-created DS1: no lineage, a list of its own. Version 1's DS1 is its counterpart by key.
describe('tx.lifecycle.apply - a data set the project re-created, a new version leaving it unchanged', () => {
	const testCases: SclTest.TestCases = {
		'DS1 re-created with an FCDA list of its own, version 2 leaving DS1 as in version 1, version 1 as its base → one DS1, the project s list kept':
			{
				// the project's DS1 (b1000000-...-000b) lists LGOS1's Beh only; version 1 and 2 list Q0XCBR1's Pos
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDs1ReCreated,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[count(default:DataSet)=1]/default:DataSet[@name="DS1"][@uuid="b1000000-0000-4000-8000-00000000000b"][count(default:FCDA)=1]/default:FCDA[@lnClass="LGOS"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBase })
})
