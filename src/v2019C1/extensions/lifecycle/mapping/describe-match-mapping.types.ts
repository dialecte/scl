import type { NameMatchOffer } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { AnyRefOrRecord } from '@dialecte/core'

/** What the report says of one element a newer template adds that the project holds by name. */
export type DescribeMatchMappingParams = {
	/** What the key pass offered for it. */
	offer: NameMatchOffer
	/** The instance the offer is made for. */
	placedFor: AnyRefOrRecord
}
