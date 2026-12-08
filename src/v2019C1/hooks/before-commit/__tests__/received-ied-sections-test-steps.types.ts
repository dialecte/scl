import type { WriteTestCase } from './received-dataflow-ieds-test-steps.types'

/** A case the commit must refuse on a received IED's LN link or address: the error, the IED and the record it names. */
export type SectionRefusedTestCase = WriteTestCase & {
	key: 'LNODE_BINDING_FIXED' | 'RECEIVED_IED_ADDRESS_WRITTEN'
	ied: string
	record: { tagName: string; id?: string }
}
