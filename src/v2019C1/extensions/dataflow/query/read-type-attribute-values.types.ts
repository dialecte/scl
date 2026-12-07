import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type * as Core from '@dialecte/core'

/** The logical nodes whose type is read, each with the data object, and the data attribute of it, whose default values are wanted. */
export type ReadTypeAttributeValuesParams = {
	nodes: readonly { record: Core.AnyRawRecord; dataObject: string }[]
	attribute: string
	/** The template's types when the caller read them already; else they are read. */
	types?: ValueTypes
}
