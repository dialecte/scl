import type { Config } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** A case on a project (`targetXml`) updated from an IID (`sourceXml`): the references P1 lists after the update, in order. */
export type RecordedCase = SclTest.BaseXmlTestCase & {
	/** `<fileType> <fileName> <fileUuid> <version> <revision>` of each reference of P1, `-` for an absent attribute. */
	expectedReferences: string[]
}

/** A case counting the calls the update makes on the IID. */
export type ReadsCase = SclTest.BaseXmlTestCase & {
	/** The calls of the record, by `<method>[:<tag>]`, each counted: the same call without the record, plus one. */
	expectedRecordCalls: Record<string, number>
	/** The number of calls on the IID in all: the same call without the record, plus the four of the record. */
	expectedTotal: number
}

/** A specification IED updated from an IID, then the template of its substation updated. */
export type SpecificationCase = SclTest.BaseXmlTestCase & {
	/** The revised substation template the project is updated from after the IID. */
	templateXml: string
}

/** What a report tells of the copy the substation template update lists for P1 after the IID update. */
export type CopyTold = {
	warnings: { code: string; reason: string | undefined }[]
}

/** The update of the substation template, its report made. */
export type SsdUpdate = {
	verb: 'ssd'
	sourceQuery: Core.Query<Config>
	ref: { tagName: 'Bay'; id: string }
	anchor: { tagName: 'VoltageLevel'; id: string }
	scenario: 'template'
	report: DiffReport
}
