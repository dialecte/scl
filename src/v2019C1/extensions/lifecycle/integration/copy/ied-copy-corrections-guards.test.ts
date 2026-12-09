import { applyCopyFrom } from './copy-helpers'
import targetXml from './fixtures/a-target-holding-the-publisher-p2.scd.xml?raw'
import sourceXml from './fixtures/an-ied-naming-ieds-the-document-lacks.scd.xml?raw'
import anotherXml from './fixtures/another-scd-of-the-project.xml?raw'
import { decideFamilies, iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// The target of the N3c guard: the document of a-target-holding-the-publisher-p2.scd.xml with P2 under the fixed right.
const fixedTargetXml = `<SCL xmlns="http://www.iec.ch/61850/2003/SCL" xmlns:eIEC61850-6-100="http://www.iec.ch/61850/2019/SCL/6-100" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:dev="http://dialecte.dev/XML/DEV" version="2007" revision="C" release="5" eIEC61850-6-100:version="2019" eIEC61850-6-100:revision="C" eIEC61850-6-100:release="1" dev:db-id="target">
	<Header id="target" fileType="SCD" uuid="a0000000-0000-4000-8000-000000000003" version="1" revision="A"/>
	<IED name="P2" uuid="a0000000-0000-4000-8000-000000000030" engRight="fix" dev:db-id="p2">
		<AccessPoint name="AP1" uuid="a0000000-0000-4000-8000-000000000031"><Server><Authentication/>
			<LDevice inst="LD0" uuid="a0000000-0000-4000-8000-000000000032">
				<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="a0000000-0000-4000-8000-000000000033"><DataSet name="DS"><FCDA ldInst="LD0" prefix="" lnClass="GGIO" lnInst="1" doName="Ind" daName="stVal" fc="ST" lnUuid="a0000000-0000-4000-8000-000000000034"/></DataSet><GSEControl name="gcb2" appID="P2LD0/LLN0.gcb2" confRev="1" datSet="DS" uuid="a0000000-0000-4000-8000-000000000035"></GSEControl></LN0>
				<LN lnClass="GGIO" inst="1" prefix="" lnType="GGIO_T" uuid="a0000000-0000-4000-8000-000000000034"></LN>
			</LDevice>
		</Server></AccessPoint>
	</IED>
	<DataTypeTemplates>
		<LNodeType id="LLN0_T" lnClass="LLN0"><DO name="Beh" type="ENS_T"/></LNodeType>
		<LNodeType id="GGIO_T" lnClass="GGIO"><DO name="Ind" type="SPS_T"/></LNodeType>
		<LNodeType id="LGOS_T" lnClass="LGOS"><DO name="GoCBRef" type="ORG_T"/></LNodeType>
		<LNodeType id="NOTE_T" lnClass="GGIO"><DO name="Desc" type="DPL_T"/></LNodeType>
		<LNodeType id="REF_T" lnClass="GGIO"><DO name="Ref" type="ORF_T"/></LNodeType>
		<LNodeType id="FIXREF_T" lnClass="GGIO"><DO name="Ref" type="FIXORF_T"/></LNodeType>
		<DOType id="ENS_T" cdc="ENS"><DA name="stVal" fc="ST" bType="INT32"/></DOType>
		<DOType id="SPS_T" cdc="SPS"><DA name="stVal" fc="ST" bType="BOOLEAN"/></DOType>
		<DOType id="ORG_T" cdc="ORG"><DA name="setSrcRef" fc="SP" bType="ObjRef" valImport="true"/></DOType>
		<DOType id="DPL_T" cdc="DPL"><DA name="d" fc="DC" bType="VisString255"/></DOType>
		<DOType id="FIXORF_T" cdc="ORG"><DA name="ref" fc="SP" bType="ObjRef" valImport="false"/></DOType>
		<DOType id="ORF_T" cdc="ORG"><DA name="ref" fc="SP" bType="ObjRef" valImport="true"/></DOType>
	</DataTypeTemplates>
</SCL>
`

// Guards, green on the code before the lot (a copy from another document clears every supervision): they hold the rule the
// lot gives supervisions (they follow their publisher) from clearing a supervision that has no input group to follow.
// Fixtures: see ied-copy-corrections-bindings.test.ts.

const P1_IN_TARGET = iedNamed('P1')
const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: TARGET_ROOT }
const LGOS_OF_P2 = '//default:LN[@lnClass="LGOS"][@inst="2"]'

describe('ied copy corrections - a copy from another document, supervisions cleared', () => {
	type AnotherCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		families: Readonly<Record<string, 'accept' | 'skip'>>
	}

	const testCases: SclTest.TestCases<AnotherCase> = {
		// the target holds P2 and its gcb2: the group of inputs is dropped
		'P1 into a target holding P2, nothing decided → the supervision of gcb2 cleared with its input':
			{
				sourceXml,
				targetXml,
				families: {},
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}${LGOS_OF_P2}`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P2LD0/LLN0.gcb2"]`],
			},
		// the target holds P9 and P3, no P2: the source alone holds the publisher of gcb2
		'P1 into a target without P2, inputs kept → the input from P2 a placeholder, the supervision of gcb2 cleared':
			{
				sourceXml,
				targetXml: anotherXml,
				families: { input: 'accept' },
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}${LGOS_OF_P2}`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P2LD0/LLN0.gcb2"]`],
			},
		// the target holds P2 with the fixed engineering right: its gcb2 takes no registration
		'P1 into a target holding P2 with the fixed right, inputs kept → the input dropped to its address, the supervision of gcb2 cleared':
			{
				sourceXml,
				targetXml: fixedTargetXml,
				families: { input: 'accept' },
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}${LGOS_OF_P2}`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P2LD0/LLN0.gcb2"]`],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<AnotherCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: P1_FROM_SOURCE,
				decide: decideFamilies(testCase.families),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
