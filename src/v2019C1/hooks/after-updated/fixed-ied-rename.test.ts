import breakerSubscribedByAFullAndAFixIed from '../before-delete/fixtures/breaker-subscribed-by-a-full-and-a-fix-ied.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A fix IED is not written: its references keep the names they gave, no longer the renamed element's path. */
const FIX_IED_KEEPS_ITS_NAMES: SclTest.BaseXmlTestCase['allowInvalidOutput'] = {
	reason:
		'an IED with the fix engineering right is never written: its references keep the former names',
	violations: [{ check: 'references', code: 'path' }],
}

// An IED with the fix engineering right is never written: the names a rename brings to the references naming the
// renamed element by uuid are left out of a fix IED, and written in an IED with the full right as before. IED8 (full)
// and IED9 (fix) subscribe to IED7's breaker position and control it, each by uuid.
describe('rename followers - a referrer inside an IED with the fix engineering right keeps the names it gives', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		renamed: Scl.Ref<Scl.ElementsOf>
		attributes: Record<string, string>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the breaker renamed XCBR2 → the full IED8 input and control name XCBR2, the fix IED9 ones still XCBR1':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				allowInvalidOutput: FIX_IED_KEEPS_ITS_NAMES,
				renamed: { tagName: 'LN', id: 'xcbr7' },
				attributes: { inst: '2' },
				expectedQueries: [
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posStVal"][@lnClass="XCBR"][@lnInst="2"]',
					'//default:IED[@name="IED8"]//default:ExtCtrl[@intAddr="posOper"][@lnInst="2"]',
					'//default:IED[@name="IED9"]//default:ExtRef[@intAddr="posStVal"][@lnClass="XCBR"][@lnInst="1"]',
					'//default:IED[@name="IED9"]//default:ExtCtrl[@intAddr="posOper"][@lnInst="1"]',
				],
			},
		'the publisher IED7 renamed PUB → the full IED8 input and key server name PUB, the fix IED9 ones still IED7':
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
				allowInvalidOutput: FIX_IED_KEEPS_ITS_NAMES,
				renamed: { tagName: 'IED', id: 'ied7' },
				attributes: { name: 'PUB' },
				expectedQueries: [
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posStVal"][@iedName="PUB"]',
					'//default:IED[@name="IED8"]/default:KDC[@iedName="PUB"]',
					'//default:IED[@name="IED9"]//default:ExtRef[@intAddr="posStVal"][@iedName="IED7"]',
					'//default:IED[@name="IED9"]/default:KDC[@iedName="IED7"]',
				],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async function rename(tx) {
			await tx.update(testCase.renamed, { attributes: testCase.attributes })
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
