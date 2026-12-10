import type { ValuePath } from '../transaction/build-ied.types'
import type { ValueKind } from './value-kind.types'
import type { Scl } from '@/v2019C1/config'
import type { DataTypeRecords } from '@/v2019C1/extensions/data-model/query/read-data-type-records.types'
import type { IedKind } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.types'
import type { MappedLNode } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'
import type { AnyRawRecord } from '@dialecte/core'

/** An element of the process section with the elements above it, outermost first. */
export type SectionElement = { record: AnyRawRecord; ancestry: readonly AnyRawRecord[] }

/** A logical node of the target IED, as the build needs it. */
export type TargetLogicalNode = {
	ref: Scl.Ref<'LN' | 'LN0'>
	identity: { prefix: string; lnClass: string; inst: string }
	lnType: string
	uuid: string
	/** What it holds that uses it: control blocks, data sets, logs, inputs. */
	holds: Scl.Ref<Scl.ElementsOf>[]
}

/** A logical device of the target IED with its logical nodes. */
export type TargetLDevice = {
	ref: Scl.Ref<'LDevice'>
	inst: string
	logicalNodes: TargetLogicalNode[]
}

/** An LNode the build is asked to implement. */
export type RequestedLNode = {
	ref: Scl.Ref<'LNode'>
	record: AnyRawRecord
	/** Absent when the LNode is not in the process section (a function template). */
	section?: SectionElement
	/** The LN or LN0 implementing it, when one does. */
	implementation?: MappedLNode
}

/** A LNodeType the `lnType` rule may choose. */
export type TypeCandidate = { id: string; lnClass: string; inTargetDocument: boolean }

/** Everything a build plan is made from, read in a fixed number of reads. */
export type BuildInput = {
	ied: { ref: Scl.Ref<'IED'>; name: string; kind?: IedKind }
	servers: Scl.Ref<'Server'>[]
	lDevices: TargetLDevice[]
	/** The types the logical nodes of the target IED use. */
	targetIedTypes: ReadonlySet<string>
	lnodes: RequestedLNode[]
	/**
	 * The LNode bound to each logical node of the target IED, by the logical node's id: by `lnUuid` (a truthy one decides
	 * alone), else by its names (`iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst`).
	 */
	boundLNodeOf: ReadonlyMap<string, SectionElement>
	/** The function-likes whose names may clash: the context document's process section, in document order. */
	clashSet: SectionElement[]
	/** The target document's LNodeTypes, then the context document's it lacks, each in document order. */
	types: TypeCandidate[]
	/** The values each LNode asked for specifies, by LNode id, in document order. */
	specifiedValues: ReadonlyMap<string, SpecifiedValue[]>
	/** The values each logical node of the target IED an LNode asked for is bound to holds, by logical node id. */
	heldValues: ReadonlyMap<string, HeldValue[]>
	/** Read only when a value is specified. */
	valueTypes: ValueTypes
	/** The specification naming of each LNode asked for that has one, by LNode id. */
	specNamingOf: ReadonlyMap<string, SpecNaming>
	/** What names each unbound logical node of the target IED by its uuid (an LNode aside), by uuid. */
	usersOf: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>[]>
}

/** The specification naming of an LNode: its record and the logical node identity it specifies. */
export type SpecNaming = {
	ref: Scl.Ref<'LNodeSpecNaming'>
	prefix: string
	lnClass: string
	inst: string
	ldInst: string
	iedName: string
}

/** A value an LNode specifies: a DAS with at least one `Val`, and where it sits below the LNode. */
export type SpecifiedValue = {
	das: Scl.Ref<'DAS'>
	path: ValuePath
	vals: { value: string; sGroup?: string }[]
	valKind?: ValueKind
	/** The specification names a `valKind` the schema refuses: it is not copied. */
	valKindDropped?: true
	valImport?: string
}

/** A value a logical node of the target IED already holds: a DAI with its values, and where it sits. */
export type HeldValue = {
	dai: Scl.Ref<'DAI'>
	/** The DOI the value sits below. */
	doi: Scl.Ref<'DOI'>
	path: ValuePath
	vals: { value: string; sGroup?: string }[]
	valKind?: string
	valImport?: string
}

/** The data types the values are resolved through: the target document's, and the context document's when another. */
export type ValueTypes = { target?: DataTypeRecords; context?: DataTypeRecords }
