import { UUID_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'

const [categoryPair] = UUID_REFERENCE_PAIRS.FunctionCategoryRef
const [functionPair] = UUID_REFERENCE_PAIRS.FunctionRef

/** The application's link to a category: the reference, the attribute naming the category, what it may name. */
export const CATEGORY_LINK = {
	refTag: 'FunctionCategoryRef',
	uuidAttr: categoryPair.attribute.uuid,
	targetTags: categoryPair.target,
} as const

/** The application's reference to a function it composes. */
export const COMPOSED_FUNCTION_LINK = {
	refTag: 'FunctionRef',
	uuidAttr: functionPair.attribute.uuid,
} as const

/** The tag of the category a link names that holds the others. */
export const [CATEGORY_TAG] = CATEGORY_LINK.targetTags
