import { ALL_XMLNS_NAMESPACES } from '@/v2019C1/test'

export const EMPTY_TARGET = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES}/>`
export const CONTROL_TAGS = [
	'ReportControl',
	'GSEControl',
	'SampledValueControl',
	'LogControl',
] as const
export const SUPERVISION_REF = { tagName: 'FCDA', id: 'supervision-fcda' } as const
export const EXPECTED_WARNINGS = [
	{ code: 'supervision-left-out', source: { tagName: 'LN', id: 'omitted-supervision' } },
]

// what every extraction keeps and leaves out, whichever dataset the supervision FCDA sat in
export const KEPT_QUERIES = [
	'/default:SCL[count(default:IED)=1]/default:IED[@name="Selected"]',
	'//default:LDevice[@inst="LD1"]/default:LN0/default:DataSet[@name="Untouched"][count(default:FCDA)=1]/default:FCDA[@lnClass="PTOC"][@lnInst="1"][@doName="Status"][@daName="stVal"][@fc="ST"]',
	'//default:Private[@type="vendor.homonyms"]/*[local-name()="LN"][namespace-uri()="urn:supervision-dependencies:test"]/*[local-name()="ReportControl"][@confRev="4294967295"]',
]
export const LEFT_OUT_QUERIES = [
	'//default:IED[@name="Foreign"]',
	'//default:LN[@lnClass="LGOS" or @lnClass="LSVS"]',
	'//default:FCDA[@lnClass="LGOS" or @lnClass="LSVS"]',
]
