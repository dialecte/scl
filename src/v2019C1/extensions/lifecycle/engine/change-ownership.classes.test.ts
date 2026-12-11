import { classifyElement, readIedCapabilities, readOwnershipPolicy } from './change-ownership'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { OwnershipClass } from './change-ownership.types'
import type { SclTest } from '@/v2019C1/test'
import type { AnyTreeRecord } from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type ElementCase = SclTest.BaseXmlTestCase & {
	/** The ids of the `Val` the project may set. */
	settable: string[]
	/** The element probed, as `<tag>:<id>`. */
	probe: string
	expected: OwnershipClass
}

/** The records of a tree by `<tag>:<id>`. */
function recordsOf(
	tree: AnyTreeRecord,
): Map<string, { record: AnyTreeRecord; parent?: AnyTreeRecord }> {
	const found = new Map<string, { record: AnyTreeRecord; parent?: AnyTreeRecord }>()
	const pending: { record: AnyTreeRecord; parent?: AnyTreeRecord }[] = [{ record: tree }]
	for (let entry = pending.pop(); entry; entry = pending.pop()) {
		found.set(`${entry.record.tagName}:${entry.record.id}`, entry)
		pending.push(...entry.record.tree.map((child) => ({ record: child, parent: entry.record })))
	}
	return found
}

describe('classifyElement - an element of the device file, by what its Services let the system tool change', () => {
	const testCases: SclTest.TestCases<ElementCase> = {
		'a GOOSE control block whose Services settings are all configurable → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><GSESettings cbName="Conf" datSet="Conf" appID="Conf"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<GSEControl name="g" appID="g" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'GSEControl:gcb',
			expected: 'shared',
		},
		'a GOOSE control block of a device with no GSESettings → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<GSEControl name="g" appID="g" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'GSEControl:gcb',
			expected: 'device-owned',
		},
		'a GOOSE control block whose datSet setting is left out, so fixed → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><GSESettings cbName="Conf" appID="Conf"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<GSEControl name="g" appID="g" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'GSEControl:gcb',
			expected: 'device-owned',
		},
		'a data set a configurable control block names, and its entry (DataSet) → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><GSESettings cbName="Conf" datSet="Conf" appID="Conf"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<DataSet name="DS1" ${id}="ds"><FCDA ldInst="LD0" lnClass="LLN0" doName="Beh" fc="ST" ${id}="fc"/></DataSet>
								<GSEControl name="g" appID="g" datSet="DS1" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'DataSet:ds',
			expected: 'shared',
		},
		'a data set a configurable control block names, and its entry (FCDA) → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><GSESettings cbName="Conf" datSet="Conf" appID="Conf"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<DataSet name="DS1" ${id}="ds"><FCDA ldInst="LD0" lnClass="LLN0" doName="Beh" fc="ST" ${id}="fc"/></DataSet>
								<GSEControl name="g" appID="g" datSet="DS1" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'FCDA:fc',
			expected: 'shared',
		},
		'a data set a block of a fixed device names, and its entry (DataSet) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<DataSet name="DS1" ${id}="ds"><FCDA ldInst="LD0" lnClass="LLN0" doName="Beh" fc="ST" ${id}="fc"/></DataSet>
								<GSEControl name="g" appID="g" datSet="DS1" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'DataSet:ds',
			expected: 'device-owned',
		},
		'a data set a block of a fixed device names, and its entry (FCDA) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0">
								<DataSet name="DS1" ${id}="ds"><FCDA ldInst="LD0" lnClass="LLN0" doName="Beh" fc="ST" ${id}="fc"/></DataSet>
								<GSEControl name="g" appID="g" datSet="DS1" ${id}="gcb"/>
							</LN0></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'FCDA:fc',
			expected: 'device-owned',
		},
		'a supervision logical node of an access point admitting subscriptions → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><SupSubscription maxGo="2" maxSv="0"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="LGOS" inst="1" lnType="T" ${id}="lgos"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LGOS" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'LN:lgos',
			expected: 'shared',
		},
		'a sampled values supervision logical node of a device admitting only GOOSE subscriptions → device-owned':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><SupSubscription maxGo="2" maxSv="0"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="LSVS" inst="1" lnType="T" ${id}="lsvs"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LSVS" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
				settable: [],
				probe: 'LN:lsvs',
				expected: 'device-owned',
			},
		'a sampled values supervision logical node of a device admitting sampled values subscriptions → shared':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><SupSubscription maxGo="0" maxSv="2"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="LSVS" inst="1" lnType="T" ${id}="lsvs"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LSVS" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
				settable: [],
				probe: 'LN:lsvs',
				expected: 'shared',
			},
		'an input holding an internal address (ExtRef) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="PTRC" inst="1" lnType="T" ${id}="ln">
								<Inputs ${id}="inputs"><ExtRef intAddr="TripIn" ${id}="ext"/></Inputs>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="PTRC" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'ExtRef:ext',
			expected: 'device-owned',
		},
		'an input holding no internal address (ExtRef) → system-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="PTRC" inst="1" lnType="T" ${id}="ln">
								<Inputs ${id}="inputs"><ExtRef iedName="OTHER" ${id}="ext"/></Inputs>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="PTRC" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'ExtRef:ext',
			expected: 'system-owned',
		},
		'a data attribute instance holding a settable value and a valKind (DAI) → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="setting" valKind="Set" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: ['v'],
			probe: 'DAI:dai',
			expected: 'shared',
		},
		'a supervision logical node of a device that admits none → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="LGOS" inst="1" lnType="T" ${id}="lgos"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LGOS" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'LN:lgos',
			expected: 'device-owned',
		},
		'a data attribute instance holding one settable value (DAI) → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="setting" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: ['v'],
			probe: 'DAI:dai',
			expected: 'shared',
		},
		'a data attribute instance holding one settable value (DOI) → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="setting" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: ['v'],
			probe: 'DOI:doi',
			expected: 'shared',
		},
		'a data attribute instance holding a settable value and an sAddr (DAI) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="setting" sAddr="A1" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: ['v'],
			probe: 'DAI:dai',
			expected: 'device-owned',
		},
		'a data attribute instance holding a settable value and an sAddr (DOI) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="setting" sAddr="A1" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: ['v'],
			probe: 'DOI:doi',
			expected: 'device-owned',
		},
		'a data attribute instance holding a value the project may not set (DAI) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="fixed" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'DAI:dai',
			expected: 'device-owned',
		},
		'a data attribute instance holding a value the project may not set (DOI) → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln">
								<DOI name="Pos" ${id}="doi"><DAI name="fixed" ${id}="dai"><Val ${id}="v">1</Val></DAI></DOI>
							</LN></LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			settable: [],
			probe: 'DOI:doi',
			expected: 'device-owned',
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ElementCase>): Promise<void> {
		const tree = await source.query.any.getTree({ tagName: 'IED', id: 'ied' })
		if (!tree) throw new Error('IED not found')
		const policy = readOwnershipPolicy({
			sourceTree: tree,
			capabilities: readIedCapabilities({ sourceTree: tree }),
		})
		const settableValues = new Map(testCase.settable.map((valId) => [valId, {}]))
		const { record, parent } = recordsOf(tree).get(testCase.probe) ?? {}
		if (!record) throw new Error(`${testCase.probe} not found`)
		const { ownership } = classifyElement({
			tagName: record.tagName,
			section: 'ied',
			record,
			parent,
			policy,
			settableValues,
		})
		expect(ownership).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
