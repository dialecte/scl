import { enumeratedValues } from '@dialecte/core/utils'

import { DEFINITION } from '@/v2019C1/definition'

/** The datatype of the `valKind` a data attribute instance carries, as the definition declares it. */
export const VALUE_KIND_DATATYPE = DEFINITION.DAI.attributes.details.valKind.type

/** The kinds of value the schema admits, read from the definition. */
export const VALUE_KINDS: readonly string[] = enumeratedValues(VALUE_KIND_DATATYPE)

/** The blanks the schema collapses: a run of them reads as one space. */
export const COLLAPSED_BLANKS = /[\t\n\r ]+/g

/** The one blank a collapsed value may still hold at either end. */
export const END_BLANK = /^ | $/g
