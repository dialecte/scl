/** What may follow the names an object reference value starts with: nothing, its logical node (`/`) or its data (`.`). */
export const OBJECT_REFERENCE_BOUNDARIES: ReadonlySet<string> = new Set(['', '/', '.'])

/** The basic type of a data attribute whose values are object references. */
export const OBJECT_REFERENCE_BASIC_TYPE = 'ObjRef'

/** The element holding the value of a data attribute in an IED. */
export const DATA_ATTRIBUTE_INSTANCE_TAG = 'DAI'

/** The elements whose `lnType` gives the type the data instances below them follow. */
export const LOGICAL_NODE_TAGS: ReadonlySet<string> = new Set(['LN', 'LN0'])
