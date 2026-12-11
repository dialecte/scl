import { collectUuids, indexByMatchKey } from './match-key'
import { pairByKeyOnLineageMiss } from './pair-by-key'
import { readTargetIndexes } from './pair-by-target'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'
import type { AnyTreeRecord } from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The references paired: `<source id> > <instance id>`. */
	expected: string[]
}

// The two IED trees of a case, the elements paired by lineage (`templateUuid`) or by key, as `pairWithBase` reads them
async function pairTheTrees(
	params: SclTest.ActParams<TestCase> & { withTargetIndexes: boolean },
): Promise<string[]> {
	const { source, target } = params
	if (!target) throw new Error('target required')
	const sourceTree = await source.query.any.getTree({ tagName: 'IED', id: 'ied-s' })
	const instanceTree = await target.query.any.getTree({ tagName: 'IED', id: 'ied-t' })
	if (!sourceTree || !instanceTree) throw new Error('IED tree not found')
	const index = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(target.query, { node: instanceTree, index, matchKey: 'templateUuid' })
	const sourceUuids = new Set<string>()
	await collectUuids(source.query, { node: sourceTree, out: sourceUuids })
	const { matches } = pairByKeyOnLineageMiss({
		sourceTree,
		instanceTree,
		index,
		sourceUuids,
		matchKey: 'templateUuid',
		systemElementsPair: true,
		targetIndexes: params.withTargetIndexes
			? readTargetIndexes({ sourceTree, instanceTree })
			: undefined,
	})
	const references = referencesOf(sourceTree)
	return [...matches]
		.filter(([sourceId]) => references.has(sourceId))
		.map(([sourceId, instanceId]) => `${sourceId} > ${instanceId}`)
		.sort()
}

describe('pairing a reference with no uuid of its own by what it names', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'two entries of a data set listed in the other order → each paired with the entry naming the same data':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xs"/><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="ps"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="pt"/><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xt"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: ['ps > pt', 'xs > xt'],
			},
		'two entries naming logical nodes of another device, one of them renamed by the project, the device walked after the one holding the data set → each paired with the entry naming the same data':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" uuid="xcbr-src" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice>
								<LDevice inst="LD1" ${id}="ld1-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xs"/><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="ps"/></DataSet>
									</LN0>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN prefix="SUP" lnClass="XCBR" inst="1" lnType="T" uuid="xcbr-ins" templateUuid="xcbr-src" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice>
								<LDevice inst="LD1" ${id}="ld1-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="pt"/><FCDA ldInst="LD0" prefix="SUP" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" lnUuid="xcbr-ins" ${id}="xt"/></DataSet>
									</LN0>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: ['ps > pt', 'xs > xt'],
			},
		'two entries naming the same data → paired in order': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="x1s"/><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="x2s"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
			targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="x1t"/><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="x2t"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
			expected: ['x1s > x1t', 'x2s > x2t'],
		},
		'two entries naming logical nodes neither file holds, listed in the other order → each paired by the names it gives':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" lnClass="GGIO" lnInst="1" doName="Ind" fc="ST" ${id}="g1s"/><FCDA ldInst="LD0" lnClass="GGIO" lnInst="2" doName="Ind" fc="ST" ${id}="g2s"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" lnClass="GGIO" lnInst="2" doName="Ind" fc="ST" ${id}="g2t"/><FCDA ldInst="LD0" lnClass="GGIO" lnInst="1" doName="Ind" fc="ST" ${id}="g1t"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: ['g1s > g1t', 'g2s > g2t'],
			},
		'an entry naming data of a logical node the project does not hold → not paired': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xs"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
			targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="pt"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
			expected: [],
		},
		'an entry giving the names of a candidate that names another logical node of the project → not paired by names':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xs"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" uuid="xcbr-src" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" uuid="ptrc-src" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xt"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" uuid="own-ins" templateUuid="ptrc-src" ${id}="xcbr-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: [],
			},
		'two IEDName elements of a control block listed in the other order → each paired with the one naming the same IED':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<GSEControl name="gcb1" appID="gcb1" ${id}="gcb-s"><IEDName ${id}="bs">IED_B</IEDName><IEDName ${id}="cs">IED_C</IEDName></GSEControl>
									</LN0>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<GSEControl name="gcb1" appID="gcb1" ${id}="gcb-t"><IEDName ${id}="ct">IED_C</IEDName><IEDName ${id}="bt">IED_B</IEDName></GSEControl>
									</LN0>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: ['bs > bt', 'cs > ct'],
			},
	}

	async function act(params: SclTest.ActParams<TestCase>): Promise<void> {
		const paired = await pairTheTrees({ ...params, withTargetIndexes: true })
		expect(paired).toEqual([...params.testCase.expected].sort())
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('pairing a reference with no uuid of its own in a leg without target indexes', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'the same two entries of a data set listed in the other order, no target indexes given → paired by position':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="src">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-s" ${id}="ied-s"><AccessPoint name="AP1" ${id}="ap-s"><Server ${id}="srv-s"><Authentication ${id}="auth-s"/>
								<LDevice inst="LD0" ${id}="ld0-s">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-s">
										<DataSet name="DS1" ${id}="ds-s"><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xs"/><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="ps"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-s"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-s"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-s"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-s"/></DataTypeTemplates>
				</SCL>
			`,
				targetXml: /* xml */ `
				<SCL ${ns} ${id}="ins">
					<Header id="H" ${id}="hdr"/>
					<IED name="IED1" uuid="ied-t" templateUuid="ied-s" ${id}="ied-t"><AccessPoint name="AP1" ${id}="ap-t"><Server ${id}="srv-t"><Authentication ${id}="auth-t"/>
								<LDevice inst="LD0" ${id}="ld0-t">
									<LN0 lnClass="LLN0" inst="" lnType="T" ${id}="ln0-t">
										<DataSet name="DS1" ${id}="ds-t"><FCDA ldInst="LD0" lnClass="PTRC" lnInst="1" doName="Beh" daName="stVal" fc="ST" ${id}="pt"/><FCDA ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST" ${id}="xt"/></DataSet>
									</LN0>
									<LN prefix="Q0" lnClass="XCBR" inst="1" lnType="T" ${id}="xcbr-t"/>
									<LN lnClass="PTRC" inst="1" lnType="T" ${id}="ptrc-t"/>
								</LDevice></Server></AccessPoint></IED><DataTypeTemplates ${id}="dtt-t"><LNodeType id="T" lnClass="LLN0" ${id}="lnt-t"/></DataTypeTemplates>
				</SCL>
			`,
				expected: ['ps > xt', 'xs > pt'],
			},
	}

	async function act(params: SclTest.ActParams<TestCase>): Promise<void> {
		const paired = await pairTheTrees({ ...params, withTargetIndexes: false })
		expect(paired).toEqual([...params.testCase.expected].sort())
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The ids of the references with no uuid of their own below a tree (data set entries, `IEDName`). */
function referencesOf(tree: AnyTreeRecord): ReadonlySet<string> {
	const found = new Set<string>()
	const pending = [tree]
	for (let node = pending.pop(); node; node = pending.pop()) {
		if (node.tagName === 'FCDA' || node.tagName === 'IEDName') found.add(node.id)
		pending.push(...node.tree)
	}
	return found
}
