import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** The test project a pin runs in. */
export type PinProject = SclTest.ActParams<SclTest.BaseXmlTestCase>['project']

/** What the report and the apply of an update of one IED from an IID are asked with. */
export type IidUpdate = {
	verb: 'ied'
	scenario: 'fork'
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	targetInstance: Scl.Ref<'IED'>
}

/** A case on a project (`targetXml`) updated from an IID (`sourceXml`); the files P1 lists, round trip pin. */
export type RoundTripPinCase = SclTest.BaseXmlTestCase & {
	/** What the round trip tells. */
	expected: {
		groups: number
		documentUnchanged: boolean
		filesBefore: ListedFiles
		filesAfter: ListedFiles
	}
}

/** A case on a project updated from an IID that is refused. */
export type RefusalPinCase = SclTest.BaseXmlTestCase & {
	/** The refusal the report and the apply both tell. */
	expected: { key: string; meta: unknown }
}

/** A case on a project updated from an IID, its outcome asserted by queries only. */
export type SourceFilePinCase = SclTest.BaseXmlTestCase

/** A case on a project updated from an IID, every group of its report decided the same way. */
export type DecidedPinCase = SclTest.BaseXmlTestCase & {
	decision: 'accept' | 'skip'
}

/** A case on an open document (`sourceXml`), updated from another file. */
export type OpenDocumentPinCase = SclTest.BaseXmlTestCase & {
	/** The IID or the other version of the open document. */
	otherXml: string
}

/** A case on an open document imported under a name whose extension says its file type. */
export type NamedOpenDocumentPinCase = OpenDocumentPinCase & {
	openFileName: string
}

/** The files an IED lists: `<fileType> <fileName> <version> <revision>`, in order. */
export type ListedFiles = string[]
