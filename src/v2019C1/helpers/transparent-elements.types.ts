/** A record read by its tag and the namespace it is in. */
export type NamespacedRecordParams = {
	record: { tagName: string; namespace: { uri: string } }
}
