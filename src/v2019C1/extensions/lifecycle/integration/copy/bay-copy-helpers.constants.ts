import { ref } from './copy-helpers'

import type { SsdCopyCase } from './copy-helpers.types'

/** The Bay B1 of a-bay-to-copy.xml, by its record id. */
export const B1 = ref('Bay', 'b1')

/** B1 copied beside itself, under VL1. */
export const B1_IN_VL1: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl1') }

/** The copy of B1 under VL1, once its name is taken. */
export const B1_COPY = '//default:Bay[@name="B1_1"]'
