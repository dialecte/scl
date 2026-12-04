import { ref } from './copy-helpers'

// a-subfunction-to-copy.xml: S1/VL1/B1 holds C1 (naming F1 only), C2 (naming SF1), R (allocating F1 only), R2 (allocating
// SF1) and F1 (f1) holding SF1 (sf1, lineage tsf1) — its behaviour output naming ln-a, ln-a whose Block input names F2's
// CSWI1, GE1, QA1 and the nested SF2 (sf2, ln-b). B2 holds R3, F2 (CSWI1, SF3) and F5 (holding a SubFunction SF1). B3 holds
// a Function named SF1, and F7 (GE7, SF7).

export const SF1 = ref('SubFunction', 'sf1')
export const F1 = ref('Function', 'f1')
export const F2 = ref('Function', 'f2')
export const F5 = ref('Function', 'f5')
export const F7 = ref('Function', 'f7')
export const SF4 = ref('SubFunction', 'sf4')

/** The copy of SF1 under F2: a subfunction. */
export const COPY_IN_F2 = '//default:Function[@uuid="f2"]/default:SubFunction[@name="SF1"]'
/** The copy of SF1 under B2: a function. */
export const COPY_IN_B2 = '//default:Bay[@name="B2"]/default:Function[@name="SF1"]'
export const COPIED_UUIDS = ['sf1', 'sf2', 'ln-a', 'ln-b']
export const ROLE_R2 = '//v2019C1:AllocationRole[@uuid="r2"]'
