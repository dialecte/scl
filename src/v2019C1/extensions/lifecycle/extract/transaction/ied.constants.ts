import { IED_TAG, PROCESS_ROOT_TAGS } from '@/v2019C1/constants/element-tags.constants'

import type { CidSenders } from './ied.types'
import type { Scl } from '@/v2019C1/config'

/** What an IED export writes under the root of an empty target: a target already holding one is refused. */
export const EXPORTED_ROOT_TAGS: ReadonlySet<string> = new Set([IED_TAG, ...PROCESS_ROOT_TAGS])

/** The input modes an IED export offers: no input, or every input in later-binding form. */
export const INPUT_MODES: ReadonlySet<string> = new Set(['none', 'later-binding'])

/** The kinds of ISD an IED export writes. */
export const ISD_KINDS: ReadonlySet<string> = new Set(['instance', 'template'])

/** Which IEDs a CID holds besides the selected one: none, or the IEDs its inputs are bound to (see `InteractingIeds`). */
export const INTERACTING_IEDS = ['none', 'publishers'] as const

/** What a CID does with the receivers and report clients naming an IED absent from the file (see `ClientRefs`). */
export const CLIENT_REFS = ['keep', 'cleanAbsent'] as const

/** The options only a CID takes: given to another file type, refused rather than ignored. */
export const CID_ONLY_OPTIONS = ['interactingIeds', 'clientRefs'] as const

/** The options an ICD refuses: those only a CID takes, and the substation part, which a process ICD always holds. */
export const ICD_REFUSED_OPTIONS = [...CID_ONLY_OPTIONS, 'includeSubstation'] as const

/**
 * The files a real IED's export writes, by type: the extension of the name it suggests, what its first history item says,
 * whether the IED's owner is written as the project it comes from when the IED holds none (an IID goes back to the project,
 * which recognises its own IEDs by it), and whether the LNodes the IED implements are listed when its substation part is
 * not written (an IID's configuration tool may not remove a logical node they are bound to).
 */
export const REAL_IED_EXPORT_FILES = {
	CID: {
		extension: '.cid',
		initialization: 'CID initialization',
		ownerFromProject: false,
		listsBoundLNodes: false,
	},
	IID: {
		extension: '.iid',
		initialization: 'IID initialization',
		ownerFromProject: true,
		listsBoundLNodes: true,
	},
	ICD: {
		extension: '.icd',
		initialization: 'ICD initialization',
		ownerFromProject: false,
		listsBoundLNodes: false,
	},
} as const

/** The extension of the name an ISD export suggests. */
export const ISD_FILE_EXTENSION = '.isd'

/**
 * The substation part of a CID: the frames of the IED's LNodes only, no application, allocation role or power system
 * relation; a data specification keeps its mapping (the file holds the logical node it maps to).
 */
export const CID_PROCESS_OPTIONS = {
	applications: false,
	allocationRoles: false,
	powerSystemRelations: false,
	keepMappings: true,
} as const

/**
 * The substation part of an ICD: everything the IED's LNodes are framed by, applications, allocation roles and power
 * system relations included, each data specification keeping its mapping.
 */
export const ICD_PROCESS_OPTIONS = {
	applications: true,
	allocationRoles: true,
	powerSystemRelations: true,
	keepMappings: true,
} as const

/** The project state an ICD does not carry on its IED: its owner and engineering right. */
export const ICD_PROJECT_ATTRIBUTES = [
	'owner',
	'engRight',
] as const satisfies readonly Scl.AttributesOf<'IED'>[]

/** The lists of project files an ICD does not carry on its IED. */
export const ICD_OMITTED_LISTS = [
	'IEDSourceFiles',
	'MinRequestedSCDFiles',
] as const satisfies readonly Scl.ElementsOf[]

/** The senders of a file holding no other IED (an IID, a CID with `interactingIeds: 'none'`): none. */
export const NO_SENDERS: CidSenders = {
	roots: [],
	senders: [],
	connections: new Map(),
	unresolvedMembers: [],
}
