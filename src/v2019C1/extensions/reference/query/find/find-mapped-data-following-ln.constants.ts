import { LNODE_TAG, MAPPED_DATA_TAGS } from '@/v2019C1/constants/element-tags.constants'

/** The tag of the element a data sits in: the nearest above it is its `LNode`. */
export const LNODE_TAGS: ReadonlySet<string> = new Set([LNODE_TAG])

/** What is read under each root: the data the rules answer for and the `Private` they sit in. */
export const SUBTREE_COLLECT = [...MAPPED_DATA_TAGS, 'Private'] as const
