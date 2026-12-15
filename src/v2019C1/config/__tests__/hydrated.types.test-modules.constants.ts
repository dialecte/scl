import { compare, describe, describeAll, relabel } from './hydrated.types.test-modules.verbs'

/** The local modules the type fixtures extend a Document with. */
export const LOCAL_MODULES = {
	labels: { query: { describe }, transaction: { relabel } },
	ports: { query: { describeAll } },
	cmp: { query: { compare } },
}
