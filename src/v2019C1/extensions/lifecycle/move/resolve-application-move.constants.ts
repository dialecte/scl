import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

import type { ApplicationMovePlan } from './resolve-application-move.types'

/**
 * The tags of the elements that hold the composing reference, from the definition: the parents of the role holding the
 * `FunctionRef`s (an Application). The element a move reads the Functions it composes of.
 */
export const COMPOSING_TAGS: ReadonlySet<string> = new Set(SCL_DIALECTE_CONFIG.parents.FunctionRole)

/** What an element carries when nothing follows it. */
export const NOTHING_FOLLOWS: ApplicationMovePlan = { followers: [], staying: [] }
