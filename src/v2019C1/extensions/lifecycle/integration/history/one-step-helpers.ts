import { HISTORY_CHECKS, HISTORY_EXPORT } from './one-step-helpers.constants'

import { expect } from 'vitest'

import type {
	CommitMoveParams,
	ExpectHistoryUntouchedParams,
	ExpectOneHistoryStepParams,
	HistoryFlags,
	HistoryTarget,
} from './one-step-helpers.types'

/** The whole document as the file would hold it, record ids included: what a row compares, never a spot attribute. */
export async function exportDocument(params: HistoryTarget): Promise<string> {
	const { project, document } = params
	const { file } = await project.export({ documentId: document.documentId, ...HISTORY_EXPORT })
	return file.text()
}

/** Whether the document's history offers an undo and a redo, as the project's state holds them. */
export function readHistory(params: HistoryTarget): HistoryFlags {
	const { project, document } = params
	const entry = project.state.documents.get(document.documentId)
	return { canUndo: entry?.canUndo === true, canRedo: entry?.canRedo === true }
}

/**
 * Prove an operation is exactly one history step: nothing to undo or redo before it; one undo gives back the document
 * from before and leaves nothing more to undo; one redo gives back the document from after and leaves nothing more
 * to redo.
 */
export async function expectOneHistoryStep(params: ExpectOneHistoryStepParams): Promise<void> {
	const { project, document, operate } = params
	const { documentId } = document
	const target = { project, document }
	expect(readHistory(target), HISTORY_CHECKS.baseline).toEqual({ canUndo: false, canRedo: false })
	const before = await exportDocument(target)
	await operate()
	const after = await exportDocument(target)

	const undone = await project.undo(documentId)
	expect(undone, HISTORY_CHECKS.undoAnswered).not.toBe(false)
	const afterUndo = await exportDocument(target)
	expect(afterUndo, HISTORY_CHECKS.undoRestores).toBe(before)
	expect(readHistory(target).canUndo, HISTORY_CHECKS.undoLeavesNothing).toBe(false)
	const undoneAgain = await project.undo(documentId)
	expect(undoneAgain, HISTORY_CHECKS.undoSecond).toBe(false)

	const redone = await project.redo(documentId)
	expect(redone, HISTORY_CHECKS.redoAnswered).not.toBe(false)
	const afterRedo = await exportDocument(target)
	expect(afterRedo, HISTORY_CHECKS.redoRestores).toBe(after)
	expect(readHistory(target).canRedo, HISTORY_CHECKS.redoLeavesNothing).toBe(false)
	const redoneAgain = await project.redo(documentId)
	expect(redoneAgain, HISTORY_CHECKS.redoSecond).toBe(false)
}

/** Prove that what happens meanwhile, elsewhere, leaves this document's export and its (empty) history as they were. */
export async function expectHistoryUntouched(params: ExpectHistoryUntouchedParams): Promise<void> {
	const { project, document, meanwhile } = params
	const target = { project, document }
	const before = await exportDocument(target)
	await meanwhile()
	const after = await exportDocument(target)
	expect(after, HISTORY_CHECKS.untouchedExport).toBe(before)
	expect(readHistory(target), HISTORY_CHECKS.untouchedHistory).toEqual({
		canUndo: false,
		canRedo: false,
	})
}

/** Cut an element as a consumer does: `applyMove` in one transaction. */
export async function commitMove(params: CommitMoveParams): Promise<void> {
	const { document, move } = params
	await document.transaction(async function cut(tx) {
		await tx.lifecycle.applyMove(move)
	})
}
