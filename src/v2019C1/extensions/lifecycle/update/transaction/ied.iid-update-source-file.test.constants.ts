/** P1 of the project, whatever its uuid. */
export const P1_IED = '//default:IED[@name="P1"]'

/** The ICD P1 lists before an IID update, as every project of the table holds it. */
export const ICD_REFERENCE = 'ICD P1.icd - 1 A'

/** The reference to the IID of P1 as the report of the IID update records it, by revision. */
export function iidReference(fileUuid: string, revision: string): string {
	return `IID P1.iid ${fileUuid} 1 ${revision}`
}

/** The file uuid of the IID of P1, as its Header holds it. */
export const IID_FILE_UUID = 'a5000000-0000-4000-8000-000000000001'

/** The file uuid the reference of an IID imported without uuids carries: the uuid its import minted for the Header. */
export const MINTED_HEADER_UUID = '{minted Header uuid}'

/** The Header of the IID of P1 and of P1's elements: the uuid the IID's IED carries. */
export const P1_UUID = 'd5000000-0000-4000-8000-000000000001'

/** P1 as the project holds it, by its uuid. */
export const P1_OF_THE_PROJECT = `${P1_IED}[@uuid="${P1_UUID}"]`

/** PTOC2 of P1: what the IID gaining it writes. */
export const P1_PTOC2 = `${P1_IED}//default:LN[@lnClass="PTOC"][@inst="2"]`

/** PDIS1 of P1: what the revised bay template would write to its copy. */
export const P1_PDIS1 = `${P1_IED}//default:LN[@lnClass="PDIS"][@inst="1"]`

/** The file name the IID of P1 is imported under. */
export const IID_FILE_NAME = 'P1.iid'

/** The file name the template of the substation is imported under. */
export const TEMPLATE_FILE_NAME = 'Q01.ssd'

/** The reference element to the IID of P1 as an export writes it, wherever it stands. */
export const IID_REFERENCE_ELEMENT = /<SclFileReference [^>]*fileType="IID"[^>]*\/>/
