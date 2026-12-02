import type { MappedDataNode } from './resolve-data-allocation.types'

/** The data records of a process section by id, built once per section read. */
export const DATA_NODES_BY_SECTION = new WeakMap<object, ReadonlyMap<string, MappedDataNode>>()
