import { iedNamed } from '../ied-copy-helpers'

/** The `MinRequestedSCDFile` entries of the IED of that name naming that file uuid, as an XPath. */
export function entryOf(params: { iedName: string; fileUuid: string }): string {
	const { iedName, fileUuid } = params
	return `${iedNamed(iedName)}/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${fileUuid}"]`
}

/** The IED of that name, when its holder lists exactly that many entries. */
export function holdingEntries(params: { iedName: string; count: number }): string {
	const { iedName, count } = params
	return `${iedNamed(iedName)}[default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=${count}]]`
}

/** An entry of the IED of that name naming a file other than that uuid (another project's). */
export function entryNotOf(params: { iedName: string; fileUuid: string }): string {
	const { iedName, fileUuid } = params
	return `${iedNamed(iedName)}//default:MinRequestedSCDFile[@fileUuid!="${fileUuid}"]`
}

/** A holder of the IED of that name that lists no entry (an empty `MinRequestedSCDFiles`). */
export function holderWithoutEntries(params: { iedName: string }): string {
	const { iedName } = params
	return `${iedNamed(iedName)}/default:MinRequestedSCDFiles[not(default:MinRequestedSCDFile)]`
}
