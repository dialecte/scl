/** The tags of the data types, enumerations first: the order the target's types are indexed in (the first of equal signature wins). */
export const TYPE_TAGS = ['EnumType', 'DAType', 'DOType', 'LNodeType'] as const

/** Which side's name a type the import keeps under a name taken twice comes from. */
export const KEEP_NAME_TYPES_FROM = ['source', 'target'] as const
