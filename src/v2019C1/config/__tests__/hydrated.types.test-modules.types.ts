import type { Scl } from '../hydrated.types'
import type { LOCAL_MODULES } from './hydrated.types.test-modules.constants'

/** The local modules of an app, as a type. */
export type LocalModules = typeof LOCAL_MODULES

/** The query a local verb receives: core, the SCL groups and every local module. */
export type LocalQuery = Scl.ExtendedQuery<LocalModules>

/** The transaction a local transaction verb receives. */
export type LocalTransaction = Scl.ExtendedTransaction<LocalModules>

/** The document of the SCL built-ins and the local modules. */
export type LocalDocument = Scl.ExtendedDocument<LocalModules>
