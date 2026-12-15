import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE } from '@/v2019C1/test'

/** The uuid of the IED P1 of every IID of `fixtures/iid-update/`. */
export const IID_IED_UUID = 'd5000000-0000-4000-8000-000000000001'

/** P1 of the project North or of an open ISD, whatever its uuid. */
export const P1_IED = '//default:IED[@name="P1"]'

/** The IED P1 of the IID's uuid. */
export const P1_OF_THE_IID_UUID = `${P1_IED}[@uuid="${IID_IED_UUID}"]`

/** PTOC2 of P1: what the IID gaining it writes. */
export const P1_PTOC2 = `${P1_IED}//default:LN[@lnClass="PTOC"][@inst="2"]`

/** P1 lists the ICD `P1.icd` only, as North holds it. */
export const P1_LISTS_THE_ICD_ONLY = `${P1_IED}/default:IEDSourceFiles[count(default:SclFileReference)=1]/default:SclFileReference[@fileType="ICD"][@fileName="P1.icd"]`

/** The file `P1.icd` as P1 lists it before and after a no-change update. */
export const P1_FILES_AS_NORTH_HOLDS_THEM = ['ICD P1.icd 1 A']

/** An IID is never a reference of the open ICD or ISD's IED. */
export const NO_IID_REFERENCE = '//default:SclFileReference[@fileType="IID"]'

/** The element listing the files an IED was engineered from: an update that records nothing leaves it absent. */
export const NO_SOURCE_FILES = '//default:IEDSourceFiles'

/** The file name each open document is imported under. */
export const OPEN_ICD_FILE_NAME = 'P1.icd'
export const OPEN_ISD_FILE_NAME = 'P1.isd'

/** The empty document the IID of P1 is written into. */
export const EMPTY_IID = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-iid"/>`
