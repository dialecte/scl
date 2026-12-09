import { ANCESTORS, ROOT_ELEMENT } from '@/v2019C1/definition'

import type { ScopeMiss, SsdTemplateScope } from './template-scope.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The tags that hold a primary below the file root, read from the definition: the ancestors of a function or an
 * application, the root left out.
 */
export const SCOPE_CONTAINER_TAGS: ReadonlySet<string> = new Set<string>(
	[...ANCESTORS.Function, ...ANCESTORS.Application].filter(
		(tagName: Scl.ElementsOf) => tagName !== ROOT_ELEMENT,
	),
)

/** The answer for a container that holds no instance of the template. */
export const NO_INSTANCE: ScopeMiss = { kind: 'miss', reason: 'no-instance' }

/** The answer for a target that is not, and is not inside, an instance of the template. */
export const NOT_AN_INSTANCE: ScopeMiss = { kind: 'miss', reason: 'not-an-instance' }

/** Every frame and every primary: an ssd operation with no target. */
export const WHOLE_SSD_SCOPE: SsdTemplateScope = {
	frames: { kind: 'whole' },
	primaries: { kind: 'whole' },
}
