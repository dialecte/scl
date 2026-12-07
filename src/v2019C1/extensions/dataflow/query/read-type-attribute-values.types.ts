import type * as Core from '@dialecte/core'

/** The logical nodes whose type is read, each with the data object, and the data attribute of it, whose default values are wanted. */
export type ReadTypeAttributeValuesParams = {
	nodes: readonly { record: Core.AnyRawRecord; dataObject: string }[]
	attribute: string
}
