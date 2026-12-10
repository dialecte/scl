import type { Scl } from '@/v2019C1/config'

/** The kind of a value as the schema spells it: the closed `valKind` type of a data attribute instance. */
export type ValueKind = NonNullable<Scl.AttributesValueObjectOf<'DAI'>['valKind']>
