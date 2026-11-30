import unsubscribeBound from '../../extensions/dataflow/transaction/fixtures/unsubscribe/unsubscribe-bound.xml?raw'
import { subscriptionBookkeeping } from './subscription-bookkeeping'

import { toRawRecord, widen } from '@dialecte/core/helpers'
import { describe, expect } from 'vitest'

import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { planSubscriptionBookkeeping } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const fixedSubscriberXml = /* xml */ `
	<SCL xmlns="http://www.iec.ch/61850/2003/SCL" xmlns:dev="http://dialecte.dev/XML/DEV" version="2007" revision="C" release="5">
		<IED name="P"><AccessPoint name="AP1"><Server><Authentication/><LDevice inst="LD0">
			<LN0 lnClass="LLN0" inst="" lnType="LLN0_T">
				<GSEControl name="gcb" appID="gcb" confRev="1" dev:db-id="gcb"><IEDName apRef="AP1" dev:db-id="registration">S</IEDName></GSEControl>
			</LN0>
			<LN lnClass="PTOC" inst="1" lnType="PTOC_T"/>
		</LDevice></Server></AccessPoint></IED>
		<IED name="S" engRight="fix"><AccessPoint name="AP1"><Server><Authentication/><LDevice inst="LD0">
			<LN0 lnClass="LLN0" inst="" lnType="LLN0_T"/>
			<LN lnClass="GGIO" inst="1" lnType="GGIO_T"><Inputs>
				<ExtRef intAddr="in1" iedName="P" ldInst="LD0" lnClass="PTOC" lnInst="1" doName="Op" daName="general" serviceType="GOOSE" srcLDInst="LD0" srcLNClass="LLN0" srcCBName="gcb" dev:db-id="ext-ref"/>
			</Inputs></LN>
			<LN lnClass="LGOS" inst="1" lnType="LGOS_T"><DOI name="GoCBRef"><DAI name="setSrcRef"><Val dev:db-id="supervision-value">PLD0/LLN0.gcb</Val></DAI></DOI></LN>
		</LDevice></Server></AccessPoint></IED>
		<DataTypeTemplates>
			<LNodeType id="LLN0_T" lnClass="LLN0"><DO name="Beh" type="ENS_T"/></LNodeType>
			<LNodeType id="PTOC_T" lnClass="PTOC"><DO name="Op" type="ACT_T"/></LNodeType>
			<LNodeType id="GGIO_T" lnClass="GGIO"><DO name="Beh" type="ENS_T"/></LNodeType>
			<LNodeType id="LGOS_T" lnClass="LGOS"><DO name="GoCBRef" type="ORG_T"/></LNodeType>
			<DOType id="ENS_T" cdc="ENS"><DA name="stVal" fc="ST" bType="INT32"/></DOType>
			<DOType id="ACT_T" cdc="ACT"><DA name="general" fc="ST" bType="BOOLEAN"/></DOType>
			<DOType id="ORG_T" cdc="ORG"><DA name="setSrcRef" fc="SP" bType="ObjRef"/></DOType>
		</DataTypeTemplates>
	</SCL>`

describe('subscription bookkeeping respects the subscriber engineering right', () => {
	type FixedCase = SclTest.BaseXmlTestCase & { endingIds: string[] }
	runSclTestCases.withoutExport<FixedCase>({
		testCases: {
			'a fix subscriber of a deleted control block -> its supervision is kept with the reason': {
				sourceXml: fixedSubscriberXml,
				endingIds: ['gcb'],
			},
			'a fix subscriber of a deleted ExtRef control block -> its supervision is kept with the reason':
				{
					sourceXml: fixedSubscriberXml,
					endingIds: ['ext-ref'],
				},
		},
		act: async ({ source, testCase }) => {
			const context = createDataflowContext(source.query)
			const section = await context.iedSection()
			const ending = [...section.controlBlocks.values(), ...section.extRefs].filter((node) =>
				testCase.endingIds.includes(node.record.id),
			)
			const result = await planSubscriptionBookkeeping({ context, ending })
			expect(result.supervisions).toEqual([])
			expect(result.kept).toEqual([
				{ element: { tagName: 'Val', id: 'supervision-value' }, why: 'eng-right-fix' },
			])
		},
	})
	runSclTestCases.withExport({
		testCases: {
			'a publisher control block deleted with a fix subscriber -> the supervision value stays': {
				sourceXml: fixedSubscriberXml,
				allowInvalidOutput: {
					reason: 'the fixed subscriber keeps its input reference to the deleted control block',
					violations: [{ check: 'references', code: 'dangling' }],
				},
				expectedQueries: [
					'//default:IED[@name="S"][@engRight="fix"]//default:DAI[@name="setSrcRef"]/default:Val[.="PLD0/LLN0.gcb"]',
				],
				unexpectedQueries: ['//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'],
			},
		},
		act: async ({ source }) => {
			await source.transaction(async function deletePublisher(tx) {
				await tx.delete({ tagName: 'GSEControl', id: 'gcb' })
				const preview = await tx.cleanUp.commitPrune()
				expect(preview.fixedKept.map(({ record }) => record.id)).not.toContain('supervision-value')
			})
			return { assertOn: 'source' }
		},
	})
})

// P publishes gcb to S and T. S holds the last two GOOSE ExtRefs to finish and an LGOS value naming gcb.
describe('the commit finishes ended subscriptions', () => {
	runSclTestCases.withExport({
		testCases: {
			'the last ExtRef of a subscriber deleted -> its registration and supervision go': {
				// S has two GOOSE inputs on P's gcb and the LGOS value that supervises it; T remains subscribed.
				sourceXml: unsubscribeBound,
				expectedQueries: ['//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="T"]'],
				unexpectedQueries: [
					'//default:IED[@name="S"]//default:ExtRef[@intAddr="in1"]',
					'//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="S"]',
					'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]//default:Val',
				],
			},
		},
		act: async ({ source }) => {
			await source.transaction(async function deleteSubscriptions(tx) {
				await tx.delete({ tagName: 'ExtRef', id: 'ext-s-general' })
				await tx.delete({ tagName: 'ExtRef', id: 'ext-s-q' })
			})
			return { assertOn: 'source' }
		},
	})
})

describe('the commit includes a deleted subscriber subtree', () => {
	runSclTestCases.withExport({
		testCases: {
			'the logical node holding the last subscriptions deleted -> registration and supervision go':
				{
					// S's GGIO holds both GOOSE inputs and is deleted with them; its LGOS is outside that subtree.
					sourceXml: unsubscribeBound,
					expectedQueries: ['//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="T"]'],
					unexpectedQueries: [
						'//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="S"]',
						'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]//default:Val',
					],
				},
		},
		act: async ({ source }) => {
			await source.transaction(async function deleteSubscriber(tx) {
				await tx.delete({ tagName: 'LN', id: 'ln-s-ggio1' })
			})
			return { assertOn: 'source' }
		},
	})
})

describe('the commit detects a subscription cleared without unsubscribe', () => {
	runSclTestCases.withExport({
		testCases: {
			'all source attributes of the last ExtRefs cleared -> their registration and supervision go':
				{
					// Clearing S's complete bindings leaves its internal addresses and P's gcb registrations.
					sourceXml: unsubscribeBound,
					expectedQueries: [
						'//default:IED[@name="S"]//default:ExtRef[@intAddr="in1"][not(@srcCBName)]',
						'//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="T"]',
					],
					unexpectedQueries: [
						'//default:IED[@name="P"]//default:GSEControl/default:IEDName[.="S"]',
						'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]//default:Val',
					],
				},
		},
		act: async ({ source }) => {
			await source.transaction(async function clearSubscriptions(tx) {
				const attributes = {
					iedName: undefined,
					ldInst: undefined,
					prefix: undefined,
					lnClass: undefined,
					lnInst: undefined,
					lnUuid: undefined,
					doName: undefined,
					daName: undefined,
					serviceType: undefined,
					srcLDInst: undefined,
					srcPrefix: undefined,
					srcLNClass: undefined,
					srcLNInst: undefined,
					srcCBUuid: undefined,
					srcCBName: undefined,
				} as unknown as Record<string, string>
				await tx.any.update({ tagName: 'ExtRef', id: 'ext-s-general' }, { attributes })
				await tx.any.update({ tagName: 'ExtRef', id: 'ext-s-q' }, { attributes })
			})
			return { assertOn: 'source' }
		},
	})
})

describe('the commit finishes subscriptions to a deleted publisher control block', () => {
	runSclTestCases.withExport({
		testCases: {
			'a subscribed GOOSE control block deleted -> its subscribers lose the control block and their supervision goes':
				{
					// P's gcb has S and T registrations; only S carries an LGOS value naming the block.
					sourceXml: unsubscribeBound,
					expectedQueries: [
						'//default:IED[@name="S"]//default:ExtRef[@intAddr="in1"][not(@srcCBName)]',
						'//default:IED[@name="T"]//default:ExtRef[@intAddr="ti1"][not(@srcCBName)]',
						'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]',
					],
					unexpectedQueries: [
						'//default:IED[@name="P"]//default:GSEControl[@name="gcb"]',
						'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]//default:Val',
					],
				},
		},
		act: async ({ source }) => {
			await source.transaction(async function deleteControlBlock(tx) {
				await tx.delete({ tagName: 'GSEControl', id: 'gcb' })
			})
			return { assertOn: 'source' }
		},
	})
})

describe('the commit includes subscription changes from earlier steps', () => {
	runSclTestCases.withoutExport({
		testCases: {
			'an earlier step clears the last subscriptions -> its registration and supervision are planned':
				{
					sourceXml: unsubscribeBound,
				},
		},
		act: async ({ source }) => {
			let resultIds: string[] = []
			await source.transaction(async function planEarlierWrite(tx) {
				const refs = ['ext-s-general', 'ext-s-q']
				const operations: Scl.Operation[] = []
				for (const id of refs) {
					const record = await tx.getRecord({ tagName: 'ExtRef', id })
					expect(record).toBeDefined()
					const updated = {
						...record!,
						attributes: record!.attributes.filter(({ name }) =>
							['intAddr', 'uuid', 'pDO'].includes(name),
						),
					}
					operations.push({
						status: 'updated' as const,
						oldRecord: toRawRecord(widen(record!)),
						newRecord: toRawRecord(widen(updated)),
					})
				}
				const staged = new Map<'moves', Scl.Operation[]>([['moves', operations]])
				const result = await subscriptionBookkeeping({
					plan: {
						operations: [],
						query: tx,
						staged,
						state: {},
						collect: false,
					},
					writes: {
						pending: new Map(
							operations.flatMap((operation) =>
								operation.status === 'updated'
									? [[operation.newRecord.id, operation.newRecord] as const]
									: [],
							),
						),
						gone: new Set(),
					},
				})
				resultIds = result.operations.map((operation) =>
					operation.status === 'deleted' ? operation.oldRecord.id : operation.newRecord.id,
				)
			})
			expect(resultIds).toEqual(expect.arrayContaining(['iedname-s', 'val-lgos-s']))
		},
	})
})
