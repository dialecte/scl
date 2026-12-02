import type { Config, Scl } from '@/v2019C1/config'
import type { ReportedElement } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { BoundIed } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type { IedKind } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.types'
import type { ReadScopeBoundIedsParams } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord } from '@dialecte/core'

/** Why the update of an IED copy is listed and not written. */
export type IedChangesNotAppliedReason = 'replaced-by-real-ied' | 'real-ied' | 'ied-frozen'

/** A carried IED of the template whose copy an instance does not hold (skipped, deleted): never added again. */
export type IedNotInInstance = {
	code: 'ied-not-in-instance'
	/** The template's IED. */
	source: AnyRefOrRecord
	/** The instance of the template's frame that holds no copy of it. */
	instance: AnyRefOrRecord
	/** The real IEDs of the project implementing LNodes of the instance that the template ties to the IED: none when empty. */
	implementedBy: AnyRefOrRecord[]
}

/** An IED copy the update leaves as it is: what the template changes in it is not applied. */
export type IedChangesNotApplied = {
	code: 'ied-changes-not-applied'
	reason: IedChangesNotAppliedReason
	/** The project's IED, left untouched. */
	ied: AnyRefOrRecord
	/** The template's IED. */
	source: AnyRefOrRecord
	/** The instance of the template's frame it belongs to. */
	instance: AnyRefOrRecord
	/** The real IEDs of the project implementing what the template ties to the IED (a replaced S-IED's). */
	implementedBy: AnyRefOrRecord[]
	/** What the update would have changed in it: each changed node of its diff, the template's when added. */
	changes: ReportedElement[]
}

/** One IED copy of an instance of the template's frame that the update reads, and the template IED it stands for. */
export type SsdIedCopy = {
	/** The template's IED. */
	source: Scl.Ref<'IED'>
	/** The project's copy of it. */
	instance: AnyTrackedRecord
	/** The instance of the template's frame the copy belongs to. */
	frame: Scl.Ref<Scl.ElementsOf>
	/** Whether the template's IED is a real device's or a specification. */
	template: IedKind
	/** The real IEDs of the project implementing what the template ties to the copy. */
	implementedBy: Scl.Ref<'IED'>[]
}

/** The IED copies of the instances an update of a substation template reads. */
export type SsdIedInstances = {
	/** The copies of S-IEDs the update reconciles. */
	updated: SsdIedCopy[]
	/** The copies it leaves as they are, and why: a real IED replaced them, the template's IED is a real one. */
	left: (SsdIedCopy & { reason: Exclude<IedChangesNotAppliedReason, 'ied-frozen'> })[]
	/** The copies the engineering right freezes. */
	frozen: SsdIedCopy[]
	/** The template's IEDs an instance holds no copy of. */
	notInInstance: IedNotInInstance[]
}

export type ReadSsdIedInstancesParams = {
	sourceQuery: Core.Query<Config>
	/** The scope the template places: the IEDs bound to its LNodes are the ones read. */
	scopeRef: ReadScopeBoundIedsParams['scopeRef']
	/** The template's elements the update leaves out (record ids). */
	leftOut: ReadonlySet<string>
	/** The instances of the template's frame the update covers. */
	frames: readonly Scl.Ref<Scl.ElementsOf>[]
	matchKey: MatchKey
}

/** What `readFrameCopies` takes: one instance of the frame and what the template ties to its IEDs. */
export type ReadFrameCopiesParams = {
	frame: Scl.Ref<Scl.ElementsOf>
	/** The template's IEDs, each with its uuid and the uuids of the LNodes it is tied to. */
	templateIeds: readonly TemplateIed[]
	/** The IEDs of the project by the template uuid they carry as lineage. */
	copiesByLineage: ReadonlyMap<string, readonly AnyTrackedRecord[]>
}

/** A template's IED with what the update compares it by: its uuid and the uuids of the LNodes it is tied to. */
export type TemplateIed = {
	bound: BoundIed
	uuid: string
	lnodeUuids: ReadonlySet<string>
}

/** What the update does with a copy. */
export type CopyKind =
	| { kind: 'updated' }
	| { kind: 'frozen' }
	| { kind: 'left'; reason: 'replaced-by-real-ied' | 'real-ied' }

/** A real IED of an instance and the lineages of the LNodes it implements. */
export type ImplementedLineages = {
	ied: Scl.Ref<'IED'>
	lineages: ReadonlySet<string>
}
