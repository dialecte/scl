import type { AnyAttribute, AnyRawRecord } from '@dialecte/core'

/** The positional addresses of one file's records (`createImportAddresses`). */
export type ImportAddresses = {
	/**
	 * The address of `record`, told at its close with its still-open ancestors, outermost first:
	 * `/{namespace uri}|{tag}[{ordinal}]` per ancestor then the record, the ordinal counting its earlier siblings of the
	 * same namespace and tag.
	 */
	addressAtClose(params: { record: AnyRawRecord; ancestry: readonly AnyRawRecord[] }): string
}

/** The uuids one import derives (`createImportUuids`). */
export type ImportUuids = {
	/**
	 * The record to store for `record`, told at its close with its still-open ancestors and the attributes the file gave
	 * it: a new record holding the derived uuid, or `record` itself. Without `parsedAttributes`, `record` itself.
	 */
	recordAtClose(params: {
		record: AnyRawRecord
		ancestry: readonly AnyRawRecord[]
		parsedAttributes?: readonly AnyAttribute[]
	}): AnyRawRecord
}
