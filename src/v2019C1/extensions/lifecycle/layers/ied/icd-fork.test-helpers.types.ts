import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** The test project a fork on an open ICD runs in. */
export type IcdForkProject = SclTest.ActParams<SclTest.BaseXmlTestCase>['project']

export type OpenIcdForkParams = {
	project: IcdForkProject
	/** The ICD the document opened holds. */
	openXml: string
	/** The other version of it. */
	otherXml: string
}

/** One ICD imported into the project. */
export type ImportIcdParams = {
	project: IcdForkProject
	xml: string
	fileName: string
}

/** The open ICD, the other version of it and what a fork of the other onto the open one is asked with. */
export type IcdFork = {
	open: ReturnType<IcdForkProject['openDocument']>
	sourceQuery: Core.Query<Config>
	/** The IED of the other version. */
	ref: Scl.Ref<'IED'>
	/** The IED of the open ICD. */
	targetInstance: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
}
