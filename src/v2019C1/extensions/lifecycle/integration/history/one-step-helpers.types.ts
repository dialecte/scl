import type { ApplyMoveParams } from '@/v2019C1/extensions/lifecycle/move/move.types'
import type { SclTest } from '@/v2019C1/test'

type ActParams = SclTest.ActParams<SclTest.BaseXmlTestCase>

/** The project and the document a history row runs in: undo and redo are the project's, the export is the document's. */
export type HistoryTarget = {
	project: ActParams['project']
	document: ActParams['source']
}

/** What the document's history offers: an undo, a redo. */
export type HistoryFlags = { canUndo: boolean; canRedo: boolean }

export type ExpectOneHistoryStepParams = HistoryTarget & {
	/** What the row does to the document: the one operation whose history is checked. */
	operate: () => Promise<void>
}

export type ExpectHistoryUntouchedParams = HistoryTarget & {
	/** What happens meanwhile, elsewhere: the document's export stays and its history stays empty. */
	meanwhile: () => Promise<void>
}

export type CommitMoveParams = {
	document: ActParams['source']
	move: ApplyMoveParams
}
