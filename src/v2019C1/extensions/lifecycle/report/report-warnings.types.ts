import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** A node the report lists, and whether its instance is an update started from the IED the consumer names. */
export type NodeVisit = { node: DiffNode; startedFrom: boolean }
