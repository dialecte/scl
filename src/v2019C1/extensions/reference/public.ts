export * from './constants'
export type * from './constants'
export * from './guards'
export type {
	MappedData,
	ResolvedReference,
	ResolveMappedDataParams,
	ResolvedTuplePair,
	ResolveTuplesParams,
	TupleReferenceDraft,
	TupleToResolve,
} from './query'
export type {
	SclFileReferenceValues,
	SetMappedDataParams,
	SetMappedDataResult,
	WriteProvenanceParams,
	WriteProvenanceResult,
} from './transaction'

// what a path can address, read from a record alone — no query
export { getPathSegment } from './query/build/path-segment'
export type { PathSegment } from './query/build/path-segment.types'
