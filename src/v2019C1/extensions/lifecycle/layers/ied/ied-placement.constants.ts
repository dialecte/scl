import { IID_ADD_REFERENCE_POLICY } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.constants'

import type { ReferencePolicy } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** The name the IED of a template ISD carries: an ISD whose IED has another name is an instance file. */
export const TEMPLATE_ISD_IED_NAME = 'SPECIFICATION'

/** The files an IED is not placed from yet: an SCD, whose IEDs hold the identity they have in another project. */
export const UNPLACED_IED_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['SCD'])

/**
 * The files whose IED is placed with what it holds besides its own subtree (the specification an ISD carries beside it):
 * for any other, a uuid the project holds is checked on the IED and its connections only.
 */
export const IED_PLACED_WITH_ITS_FILE: ReadonlySet<SclFileType> = new Set<SclFileType>(['ISD'])

/** The elements of a source file whose uuid is the file's own identity, never an element placed: its `Header`. */
export const FILE_IDENTITY_TAGS: ReadonlySet<string> = new Set(['Header'])

/**
 * The elements of a source file an IED placement lands on the project's element of the same kind (by lineage, by name,
 * or as the same element by its uuid) rather than writing them beside it: its `SubNetwork`s. A project element of that
 * kind holding the uuid is that element, no clash; one of another kind is.
 */
export const LANDED_ON_TAGS: ReadonlySet<string> = new Set(['SubNetwork'])

/** The order a refusal names a held element in: the IED, then the levels from the top, then any other element. */
export const HELD_ELEMENT_RANK: readonly string[] = ['IED', 'Substation', 'VoltageLevel', 'Bay']

/**
 * The policy cutting the references an IED placed from a file makes to other IEDs, by file type: an IID's IED joins the
 * project as a device configured elsewhere, references to an IED the project does not hold cut. A file without a row
 * places its IED with its references as they are.
 */
export const PLACED_IED_REFERENCE_POLICIES: Readonly<
	Partial<Record<SclFileType, ReferencePolicy>>
> = {
	IID: IID_ADD_REFERENCE_POLICY,
}
