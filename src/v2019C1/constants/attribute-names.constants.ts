import type { Scl } from '@/v2019C1/config'

/**
 * SCL attribute names several modules name. Each is declared here once and imported, never restated in a feature
 * folder.
 */

/** The attribute naming an element among its siblings: an IED, an access point, a control block. */
export const NAME_ATTRIBUTE = 'name' satisfies Scl.AttributesOf<'IED'>

/** Where an input (ExtRef) or output (ExtCtrl) lands in its own device: its internal address. */
export const INTERNAL_ADDRESS_ATTRIBUTE = 'intAddr' satisfies Scl.AttributesOf<'ExtRef'> &
	Scl.AttributesOf<'ExtCtrl'>

/** The data object a signal of an input or output names. */
export const DATA_OBJECT_ATTRIBUTE = 'doName' satisfies Scl.AttributesOf<'ExtRef'> &
	Scl.AttributesOf<'ExtCtrl'>

/** The data attribute a signal of an input names. */
export const DATA_ATTRIBUTE_ATTRIBUTE = 'daName' satisfies Scl.AttributesOf<'ExtRef'>

/** The service an input expects, beside its expected data object. */
export const EXPECTED_SERVICE_ATTRIBUTE = 'pServT' satisfies Scl.AttributesOf<'ExtRef'>

/** The service a bound input receives its data by. */
export const SERVICE_TYPE_ATTRIBUTE = 'serviceType' satisfies Scl.AttributesOf<'ExtRef'>
