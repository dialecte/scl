import { isElement, isPlainObject, oneOf } from './resolution-shape.predicates'

import { KEEP_NAME_TYPES_FROM } from '@/v2019C1/extensions/data-model/transaction/import-types.constants'
import {
	ALL_ELEMENTS,
	BOUND_LOGICAL_NODE_TYPES,
	DECISION_ACTIONS,
	INPUT_PROPOSAL_WORDS,
	NOT_PERMITTED_RULES,
	REFERENCES_BY_NAME,
	SHARED_FUNCTIONS,
	SUPERVISION_POLICIES,
} from '@/v2019C1/extensions/lifecycle/contract.constants'

import type { ResolutionField } from './resolution-shape.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'

/** What one decision takes, as the refusal lists it. */
export const DECISION_SHAPES = [...DECISION_ACTIONS, '{ action, values? }'] as const

/** What a resolution is, as the refusal lists it. */
export const RESOLUTION_SHAPE = ['an object'] as const

/** What a mapping of a resolution takes, as the refusal lists it. */
export const MAPPING_SHAPES = ['{ existing: an element }', '{ create: { name? } }'] as const

/** What the decisions, the mappings and the chosen input proposals of a resolution are: a map by id. */
export const MAP_CONTAINER = ['a map'] as const

/** What a selection of elements takes: `'all'`, or a list of `{ element }`. */
const ELEMENT_SELECTION: ResolutionField = {
	allowed: [...ALL_ELEMENTS, 'a list of { element }'],
	fits: (value) =>
		(ALL_ELEMENTS as readonly unknown[]).includes(value) ||
		(Array.isArray(value) && value.every((one) => isPlainObject(one) && isElement(one.element))),
}

/**
 * What each field of a resolution takes. A field of `Resolution` left out of this table does not compile.
 */
export const RESOLUTION_FIELDS = {
	decisions: { allowed: MAP_CONTAINER, fits: (value) => value instanceof Map },
	mappings: { allowed: MAP_CONTAINER, fits: (value) => value instanceof Map },
	keepNameTypesFrom: oneOf(KEEP_NAME_TYPES_FROM),
	boundLogicalNodeTypes: oneOf(BOUND_LOGICAL_NODE_TYPES),
	referencesByName: oneOf(REFERENCES_BY_NAME),
	sharedFunctions: oneOf(SHARED_FUNCTIONS),
	consumerManagedTags: {
		allowed: ['a list of tag names'],
		fits: (value) => Array.isArray(value) && value.every((tag) => typeof tag === 'string'),
	},
	takeOver: ELEMENT_SELECTION,
	notPermitted: oneOf(NOT_PERMITTED_RULES),
	keep: ELEMENT_SELECTION,
	supervision: oneOf(SUPERVISION_POLICIES),
	inputProposals: {
		allowed: [...INPUT_PROPOSAL_WORDS, 'a map of the elements chosen'],
		fits: (value) =>
			(INPUT_PROPOSAL_WORDS as readonly unknown[]).includes(value) ||
			(value instanceof Map &&
				[...value].every(([key, element]) => typeof key === 'string' && isElement(element))),
	},
	afterApply: { allowed: ['a function'], fits: (value) => typeof value === 'function' },
} as const satisfies Record<keyof Resolution, ResolutionField>
