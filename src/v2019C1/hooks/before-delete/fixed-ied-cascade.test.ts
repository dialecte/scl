import breakerSubscribedByAFullAndAFixIed from './fixtures/breaker-subscribed-by-a-full-and-a-fix-ied.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A fix IED is not written: what it names that the delete removes is left dangling in it, as the rule wants. */
const FIX_IED_KEEPS_ITS_REFERENCES: SclTest.BaseXmlTestCase['allowInvalidOutput'] = {
	reason:
		'an IED with the fix engineering right is never written: its references to what the delete removes stay',
	violations: [{ check: 'references', code: 'dangling' }],
}

// An IED with the fix engineering right is never written: what a delete clears or removes in the IEDs naming the
// deleted element is left as it is in a fix IED, and done as before in an IED with the full right. IED8 (full) and IED9
// (fix) subscribe to IED7's breaker position, control it and take their keys from IED7's AP1, each by uuid.
describe('delete cascade - a referrer inside an IED with the fix engineering right is left as it is', () => {
	type TestCase = SclTest.BaseXmlTestCase & { deleted: Scl.Ref<Scl.ElementsOf> }

	const testCases: SclTest.TestCases<TestCase> = {
		'the breaker deleted → the fix IED9 keeps its input and its control naming it, the full IED8 loses their source':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				allowInvalidOutput: FIX_IED_KEEPS_ITS_REFERENCES,
				deleted: { tagName: 'LN', id: 'xcbr7' },
				expectedQueries: [
					'//default:IED[@name="IED9"]//default:ExtRef[@intAddr="posStVal"][@iedName="IED7"][@lnUuid="xcbr7"][@srcCBUuid="gc7"]',
					'//default:IED[@name="IED9"]//default:ExtCtrl[@intAddr="posOper"][@iedName="IED7"][@lnUuid="xcbr7"]',
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posStVal"]',
					'//default:IED[@name="IED8"]//default:ExtCtrl[@intAddr="posOper"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posStVal"][@lnUuid or @iedName or @srcCBUuid]',
					'//default:IED[@name="IED8"]//default:ExtCtrl[@lnUuid or @iedName]',
				],
			},
		'the GOOSE control block deleted → the fix IED9 input keeps naming it, the full IED8 input loses it':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				allowInvalidOutput: FIX_IED_KEEPS_ITS_REFERENCES,
				deleted: { tagName: 'GSEControl', id: 'gc7' },
				expectedQueries: [
					'//default:IED[@name="IED9"]//default:ExtRef[@srcCBName="GC"][@srcCBUuid="gc7"]',
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posStVal"][@lnUuid="xcbr7"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="IED8"]//default:ExtRef[@srcCBName or @srcCBUuid]',
				],
			},
		'the access point deleted → the key server of the fix IED9 stays, the one of the full IED8 goes':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				allowInvalidOutput: FIX_IED_KEEPS_ITS_REFERENCES,
				deleted: { tagName: 'AccessPoint', id: 'ap7' },
				expectedQueries: ['//default:IED[@name="IED9"]/default:KDC[@apUuid="ap7"]'],
				unexpectedQueries: ['//default:IED[@name="IED8"]/default:KDC'],
			},
		'the fix IED9 deleted as a whole → it goes, the full IED8 input naming its trip loses its source':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				deleted: { tagName: 'IED', id: 'ied9' },
				expectedQueries: ['//default:IED[@name="IED8"]//default:ExtRef[@intAddr="tripIn"]'],
				unexpectedQueries: [
					'//default:IED[@name="IED9"]',
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="tripIn"][@lnUuid or @iedName]',
				],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async function deleteTarget(tx) {
			await tx.delete(testCase.deleted)
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
