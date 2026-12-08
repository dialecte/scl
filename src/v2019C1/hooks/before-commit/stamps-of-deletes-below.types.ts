import type { Scl } from '@/v2019C1/config'

/** The SubNetwork or ConnectedAP a deleted record sat in, the transaction keeping it. */
export type StampAnchor = Scl.Ref<'SubNetwork' | 'ConnectedAP'>

/** A record's next level in the walk to its anchor: its parent, held by the transaction, or else to read by its id. */
export type AnchorStep = { at: Scl.RawRecord<Scl.ElementsOf> | undefined; parentId: string }

/** One level of the walk: the anchors reached, the records going on, the parents to read. */
export type AnchorLevel = {
	anchors: StampAnchor[]
	next: AnchorStep[]
	unread: Map<string, Scl.Ref<Scl.ElementsOf>>
}
