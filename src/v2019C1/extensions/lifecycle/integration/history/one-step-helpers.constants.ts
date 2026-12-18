/** What each assertion of a history check says when it fails: the guard cases pin the check a bad operation must trip. */
export const HISTORY_CHECKS = {
	baseline: 'history before the operation',
	undoAnswered: 'undo answered false',
	undoRestores: 'the export after one undo differs from the export before the operation',
	undoLeavesNothing: 'canUndo after one undo',
	undoSecond: 'a second undo answered a step',
	redoAnswered: 'redo answered false',
	redoRestores: 'the export after one redo differs from the export after the operation',
	redoLeavesNothing: 'canRedo after one redo',
	redoSecond: 'a second redo answered a step',
	untouchedExport: 'the export of the other document changed',
	untouchedHistory: 'history of the other document',
} as const

/** The export a history row compares: every record with its id, no indentation. */
export const HISTORY_EXPORT = { indent: false, withDatabaseIds: true } as const
