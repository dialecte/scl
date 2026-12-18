/**
 * The elements an FSD template file is instantiated from: a `Function` placed at a level of the template, or a
 * `FunctionTemplate` — a function with no parent level, which is instantiated as a function too.
 */
export const FSD_PLACEABLE_ROOT_TAGS = ['Function', 'FunctionTemplate'] as const

/** The actions of a decision on a group (`GroupDecision`). */
export const DECISION_ACTIONS = ['accept', 'skip'] as const

/** What a bound logical node does with the type a newer template gives it. */
export const BOUND_LOGICAL_NODE_TYPES = ['follow', 'keep'] as const

/** Whether a reference whose uuids disagree pairs by the names of what both name. */
export const REFERENCES_BY_NAME = ['never', 'placeholders'] as const

/** What a first placement does with a function the level already holds with an identical template reference. */
export const SHARED_FUNCTIONS = ['clone', 'merge'] as const

/** What an update does with a part only the device's tool may change. */
export const NOT_PERMITTED_RULES = ['apply', 'decide'] as const

/** What an update does with the project's supervision logical nodes. */
export const SUPERVISION_POLICIES = ['follow-source', 'keep-project'] as const

/** The words a selection of every element takes in place of a list: the values taken over, the edits kept. */
export const ALL_ELEMENTS = ['all'] as const

/** The words the input proposals take in place of a map: none bound, or every one proposed. */
export const INPUT_PROPOSAL_WORDS = ['none', 'all'] as const
