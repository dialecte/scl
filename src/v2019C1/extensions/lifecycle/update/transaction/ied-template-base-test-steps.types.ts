import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionRequiredReason,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

export type TemplateBaseUpdateParams = {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	/** The newer version of the device file. */
	sourceXml: string
	/** The version of the device file the IED was placed from; absent: no base is given. */
	baseXml?: string
	/** The IED of the project the update starts from. */
	targetInstance: Scl.Ref<'IED'>
}

export type DecideRequiredParams = {
	report: DiffReport
	/** The groups waiting for this reason are decided apart from the others, which are accepted. */
	reason: DecisionRequiredReason
	/** Their decision; absent: they are left out of the decisions. */
	decision: GroupDecision | undefined
}

export type GroupLine = {
	change: string
	tagName: string
	requiresDecision: DecisionRequiredReason | undefined
	/** Put back as the device file has it, the project's edit not permitted. */
	notPermitted?: true
}

export type OpenDocumentParams = {
	project: TemplateBaseUpdateParams['project']
	xml: string
	fileName: string
}

export type IedNamedParams = { query: Core.Query<Config>; name: string }
