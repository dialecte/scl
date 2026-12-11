import baseDs1LgosXcbr from './fixtures/icd-p1-version-1-ds1-holding-the-lgos1-and-xcbr1-entries.xml?raw'
import baseDs1XcbrPtrc from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Ds1WithoutServices from './fixtures/icd-p1-version-2-ds1-holding-the-xcbr1-and-ptrc1-entries-without-services.xml?raw'
import icdVersion2Ds1PtrcFirst from './fixtures/icd-p1-version-2-ds1-listing-the-ptrc1-entry-first-data-set-conf.xml?raw'
import icdVersion2Ds1XcbrBeforeLgos from './fixtures/icd-p1-version-2-ds1-listing-the-xcbr1-entry-before-the-lgos1-entry-data-set-conf.xml?raw'
import icdVersion2Allowing3 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2Lgos1BehAllowing2 from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-2-lgos.xml?raw'
import icdVersion2Lgos1BehConfDataSet from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-gse-settings-conf-dat-set.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestDs1OnlyXcbr from './fixtures/project-west-with-bay1-p1-ds1-holding-only-the-xcbr1-entry.xml?raw'
import projectWestDs1PtrcAndXcbr from './fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import projectWestDs1ReCreated from './fixtures/project-west-with-bay1-p1-ds1-re-created.xml?raw'
import projectWestSupDs1Lgos from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup-ds1-naming-lgos1-before-xcbr1.xml?raw'
import projectWestLgos1Sup from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

// Every group at its suggested action, the update of BAY1_P1 from the case's version of the file, given version 1 as its base.
function actWithBaseOf(baseXml: string) {
	return async function actWithBase(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml,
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
}

const actWithBase = actWithBaseOf(baseP1)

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

// The project re-created DS1: no lineage, a list of its own. Version 1's DS1 is its counterpart by key;
// the data set is modifiable (GSESettings datSet Conf), so the project's list stays, naming data that exists.
describe('tx.lifecycle.apply - a data set the project re-created, a new version leaving it unchanged', () => {
	const testCases: SclTest.TestCases = {
		'DS1 re-created with an FCDA list of its own, a modifiable DS1 in version 2 leaving it as in version 1, version 1 as its base → one DS1, the project s list kept, naming LGOS1 Beh':
			{
				// the project's DS1 (b1000000-...-000b) lists LGOS1's Beh only; version 1 and 2 list Q0XCBR1's Pos
				sourceXml: icdVersion2Lgos1BehConfDataSet,
				targetXml: projectWestDs1ReCreated,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[count(default:DataSet)=1]/default:DataSet[@name="DS1"][@uuid="b1000000-0000-4000-8000-00000000000b"][count(default:FCDA)=1]/default:FCDA[@lnClass="LGOS"][@doName="Beh"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="LGOS"][@doName="Pos"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBase })
})

// Two entries of DS1 the new version lists in the other order, the project unchanged: each entry pairs with the base entry
// naming the same data, never by position, so no entry is crossed or rewritten.
describe('tx.lifecycle.apply - the entries of a data set listed in another order, the project unchanged', () => {
	const testCases: SclTest.TestCases = {
		'DS1 with the XCBR1 and PTRC1 entries, version 2 listing PTRC1 first, version 1 as its base → both entries kept with their own logical node':
			{
				// version 1 lists XCBR1 then PTRC1; the project holds both, each naming its own logical node by uuid
				sourceXml: icdVersion2Ds1PtrcFirst,
				targetXml: projectWestDs1PtrcAndXcbr,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"][count(default:FCDA)=2]/default:FCDA[@lnClass="PTRC"][@doName="Beh"][@daName="stVal"][@fc="ST"][@lnUuid="b1000000-0000-4000-8000-000000000008"]',
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"]/default:FCDA[@lnClass="XCBR"][@doName="Pos"][@daName="stVal"][@fc="ST"][@lnUuid="b1000000-0000-4000-8000-000000000007"]',
				],
				// the entries are not crossed: no entry names the data of the other
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="PTRC"][@doName="Pos"]',
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="XCBR"][@doName="Beh"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBaseOf(baseDs1XcbrPtrc) })
})

// The project renamed LGOS1 (prefix SUP); the entry naming it pairs through the renamed node, whatever the order.
describe('tx.lifecycle.apply - the entries of a data set listed in another order, a logical node of one renamed', () => {
	const testCases: SclTest.TestCases = {
		'DS1 with the LGOS1 and XCBR1 entries, LGOS1 prefixed SUP by the project, version 2 listing XCBR1 first, version 1 as its base → both entries kept, each naming its own logical node':
			{
				// the project's LGOS1 entry names its node by the prefix SUP and its lnUuid; version 1 names it without a prefix
				sourceXml: icdVersion2Ds1XcbrBeforeLgos,
				targetXml: projectWestSupDs1Lgos,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"][count(default:FCDA)=2]/default:FCDA[@lnClass="XCBR"][@doName="Pos"][@daName="stVal"][@fc="ST"][@lnUuid="b1000000-0000-4000-8000-000000000007"]',
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"]/default:FCDA[@lnClass="LGOS"][@doName="Beh"][@daName="stVal"][@fc="ST"][@lnUuid="b1000000-0000-4000-8000-000000000009"]',
				],
				// the entries are not crossed (the project's prefix SUP on LGOS1 is not kept yet: that is the three-way's)
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="LGOS"][@doName="Pos"]',
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="XCBR"][@doName="Beh"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBaseOf(baseDs1LgosXcbr) })
})

// A data set the device file fixes (no service lets the system tool configure it) is the device's: whatever the project
// listed in a copy it re-created is removed as fixed, and the data set never ends empty.
describe('tx.lifecycle.apply - a fixed data set the project re-created, a new version leaving it unchanged', () => {
	const testCases: SclTest.TestCases = {
		'DS1 re-created with an FCDA list of its own, a fixed DS1 in version 2 leaving it as in version 1, version 1 as its base → one DS1, version 2 s entry added, the project s entry removed':
			{
				// the project's DS1 lists LGOS1's Beh; version 1 and 2 list Q0XCBR1's Pos and carry no Services
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDs1ReCreated,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[count(default:DataSet)=1]/default:DataSet[@name="DS1"][count(default:FCDA)=1]/default:FCDA[@lnClass="XCBR"][@doName="Pos"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:FCDA[@lnClass="LGOS"][@doName="Beh"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBase })
})

// A fixed data set the project cut down to one entry: the entry it deleted is the device's, added again.
describe('tx.lifecycle.apply - a fixed data set the project deleted an entry of, a new version leaving it unchanged', () => {
	const testCases: SclTest.TestCases = {
		'DS1 holding only the XCBR1 entry, a fixed DS1 in version 2 listing the XCBR1 and PTRC1 entries as version 1 does, version 1 as its base → the PTRC1 entry added again':
			{
				// the project deleted the PTRC1 entry; the data set stays the one DS1
				sourceXml: icdVersion2Ds1WithoutServices,
				targetXml: projectWestDs1OnlyXcbr,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[count(default:DataSet)=1]/default:DataSet[@name="DS1"][count(default:FCDA)=2]/default:FCDA[@lnClass="PTRC"][@doName="Beh"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actWithBaseOf(baseDs1XcbrPtrc) })
})
