import type {
	ConnectionLandings,
	CreatedLanding,
	PlannedLandings,
	SourceSubNetwork,
} from './connection-landings.types'
import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { CopySource } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { ContributionParams } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { InstanceDiff } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

export type IedCommunicationParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
	/** The root of the project the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	matchKey: MatchKey
	placeholderLineages?: PlaceholderLineages
	/** The source elements an IED of the project stands for, on an update: a connection to one names the project's. */
	redirectMappings?: readonly RedirectMapping[]
	/** `redirectMappings` indexed already, for a report describing several times: read when first asked for, not again. */
	redirectedSourceUuids?: () => Promise<RedirectedSourceUuids>
	/** The name the IED is placed under: its connections are written naming it. Absent: as the source names it. */
	iedName?: string
	/** The IED's slice of the source Communication, read by the caller. */
	description: IedCommunicationDescription
	/** The source Communication's subnetworks, read by the caller. */
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/**
	 * The IED is copied from this source: its connections are new ones, never the project's of the same access point.
	 * Absent: the IED is placed from a file.
	 */
	copySource?: CopySource
	/** Where the source connections of the IED land: see `ConnectionLandings`. Absent: the default. */
	connectionLandings?: ConnectionLandings
	/** Source ids not placed: the IED's own connections among them are left out (other ids are not read here). */
	leftOut?: ReadonlySet<string>
}

export type ReadSourceSubNetworksParams = {
	/** The IEDs' slices of the one source Communication, read by the caller. */
	descriptions: readonly IedCommunicationDescription[]
}

export type ReadCommunicationOfParams = {
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
}

export type DescribeIedCommunicationParams = IedCommunicationParams & { diffPolicy: DiffPolicy }

export type PlaceCreatedSubNetworkParams = {
	created: CreatedLanding
	/** The project's Communication the subnetwork is added to. */
	communication: Scl.Ref<'Communication'>
	description: IedCommunicationDescription
	/** What every contribution of the placement shares. */
	contribution: Omit<ContributionParams, 'source' | 'target' | 'leftOut' | 'landsRoot'>
}

export type AssertConnectionLandingsParams = Pick<
	IedCommunicationParams,
	| 'sourceQuery'
	| 'iedRef'
	| 'anchor'
	| 'matchKey'
	| 'connectionLandings'
	| 'leftOut'
	| 'description'
	| 'sourceSubNetworks'
> & {
	/** The verb refusing, named in the error detail. */
	operation: string
	/** An update: the IED of the project, whose own connections count as where its access points already end. */
	instanceRef?: Scl.Ref<'IED'>
}

export type DescribeLandingsParams = {
	/** What the report is asked for. */
	params: DescribeIedCommunicationParams
	planned: PlannedLandings
	description: IedCommunicationDescription
	/** The default part of the report: what the placement writes where no landing says otherwise. */
	byDefault: InstanceDiff
	/** What every contribution of the report shares. */
	contribution: Omit<ContributionParams, 'source' | 'target' | 'leftOut' | 'landsRoot'>
}
