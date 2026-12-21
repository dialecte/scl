import type { CopySource } from './copy.types'
import type { IedCopyDescription } from './describe-ied-copy.types'
import type { RenewedElement } from './renew-identifiers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { InstanceDiff } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type * as Core from '@dialecte/core'

export type ReportIedCopyParams = {
	/** The document the IED is read from. */
	sourceQuery: Core.Query<Config>
	copySource: CopySource
	iedRef: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
	/** What a taken name does: absent, the default of a copy. */
	collisions: IedCollisions | undefined
}

export type WithRenewalsParams = {
	instanceDiff: InstanceDiff
	renewals: readonly RenewedElement[]
}

export type ReportIedCopyInstanceParams = ReportIedCopyParams & {
	/** What copying the IED writes or lists, read once (`describeIedCopies`). */
	description: IedCopyDescription
}
