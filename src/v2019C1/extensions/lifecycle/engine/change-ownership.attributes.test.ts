import { classifyAttribute, readIedCapabilities, readOwnershipPolicy } from './change-ownership'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { OwnershipClass } from './change-ownership.types'
import type { SclTest } from '@/v2019C1/test'
import type { AnyTreeRecord } from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type AttributeCase = SclTest.BaseXmlTestCase & {
	/** The attribute probed, as `<tag>:<id>@<attribute>`. */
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

describe('classifyAttribute - an attribute of the device file, by what its Services let the system tool change', () => {
	const testCases: SclTest.TestCases<AttributeCase> = {
		'the prefix and inst of a logical node, no ConfLNs, desc → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" desc="d" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@desc',
			expected: 'shared',
		},
		'the prefix and inst of a logical node, no ConfLNs, inst → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" desc="d" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@inst',
			expected: 'shared',
		},
		'the prefix and inst of a logical node, no ConfLNs, lnType → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" desc="d" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@lnType',
			expected: 'device-owned',
		},
		'the prefix and inst of a logical node, no ConfLNs, prefix → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" desc="d" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@prefix',
			expected: 'shared',
		},
		'the prefix of a logical node, ConfLNs fixing it, inst → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><ConfLNs fixPrefix="true"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@inst',
			expected: 'shared',
		},
		'the prefix of a logical node, ConfLNs fixing it, prefix → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><ConfLNs fixPrefix="true"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN prefix="Q" lnClass="XCBR" inst="1" lnType="T" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@prefix',
			expected: 'device-owned',
		},
		'the inst of a logical node, ConfLNs fixing it (fixLnInst), inst → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><ConfLNs fixLnInst="true"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@inst',
			expected: 'device-owned',
		},
		'the inst of a logical node, ConfLNs fixing only the prefix, inst → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied"><Services><ConfLNs fixPrefix="true" fixLnInst="false"/></Services>
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN lnClass="XCBR" inst="1" lnType="T" ${id}="ln"/>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="XCBR" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'LN:ln@inst',
			expected: 'shared',
		},
		'the internal address of an input, desc → shared': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0"><Inputs ${id}="in"><ExtRef intAddr="Trip" desc="x" ${id}="ext"/></Inputs></LN0>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'ExtRef:ext@desc',
			expected: 'shared',
		},
		'the internal address of an input, intAddr → device-owned': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="r"><Header id="H" ${id}="h"/>
					<IED name="D" ${id}="ied">
						<AccessPoint name="AP1" ${id}="ap"><Server ${id}="srv"><Authentication ${id}="au"/>
							<LDevice inst="LD0" ${id}="ld"><LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0"><Inputs ${id}="in"><ExtRef intAddr="Trip" desc="x" ${id}="ext"/></Inputs></LN0>
							</LDevice></Server></AccessPoint></IED>
					<DataTypeTemplates ${id}="dtt"><LNodeType id="T" lnClass="LLN0" ${id}="lt"/></DataTypeTemplates>
				</SCL>`,
			probe: 'ExtRef:ext@intAddr',
			expected: 'device-owned',
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<AttributeCase>): Promise<void> {
		const tree = await source.query.any.getTree({ tagName: 'IED', id: 'ied' })
		if (!tree) throw new Error('IED not found')
		const policy = readOwnershipPolicy({
			sourceTree: tree,
			capabilities: readIedCapabilities({ sourceTree: tree }),
		})
		const [target, name = ''] = testCase.probe.split('@')
		const { record } = recordsOf(tree).get(target) ?? {}
		if (!record) throw new Error(`${target} not found`)
		const { ownership } = classifyAttribute({
			tagName: record.tagName,
			recordId: record.id,
			name,
			policy,
		})
		expect(ownership).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
