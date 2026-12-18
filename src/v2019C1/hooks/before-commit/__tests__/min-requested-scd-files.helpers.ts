const PROJECT_UUID = '11111111-2222-3333-4444-555555555555'

/** The entry an IED lists for this project's file, whatever its version. */
export function stampOf(iedName: string): string {
	return `//default:IED[@name="${iedName}"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"]`
}

/** The IED lists no entry for this project's file (the absence is read as a positive query: the list may not exist). */
export function unstampedOf(iedName: string): string {
	return `//default:IED[@name="${iedName}"][not(.//default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"])]`
}
