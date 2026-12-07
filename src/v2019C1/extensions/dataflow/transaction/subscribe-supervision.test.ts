import { GCB, RCB, runSubscribeCases, SMV } from './__tests__/subscribe-cases'
import emptyValue from './fixtures/subscribe/subscribe-supervision-empty-value.xml?raw'
import imported from './fixtures/subscribe/subscribe-supervision-imported.xml?raw'
import ldName from './fixtures/subscribe/subscribe-supervision-ldname.xml?raw'
import noNamePlate from './fixtures/subscribe/subscribe-supervision-no-name-plate.xml?raw'
import noObject from './fixtures/subscribe/subscribe-supervision-no-object.xml?raw'
import noReference from './fixtures/subscribe/subscribe-supervision-no-reference.xml?raw'
import none from './fixtures/subscribe/subscribe-supervision-none.xml?raw'
import notInType from './fixtures/subscribe/subscribe-supervision-not-in-type.xml?raw'
import oneSettable from './fixtures/subscribe/subscribe-supervision-one-settable.xml?raw'
import publisherOnly from './fixtures/subscribe/subscribe-supervision-publisher-only.xml?raw'
import readOnlyType from './fixtures/subscribe/subscribe-supervision-read-only-type.xml?raw'
import readOnly from './fixtures/subscribe/subscribe-supervision-read-only.xml?raw'
import report from './fixtures/subscribe/subscribe-supervision-report.xml?raw'
import supervised from './fixtures/subscribe/subscribe-supervision-supervised.xml?raw'
import sv from './fixtures/subscribe/subscribe-supervision-sv.xml?raw'
import taken from './fixtures/subscribe/subscribe-supervision-taken.xml?raw'
import twoFree from './fixtures/subscribe/subscribe-supervision-two-free.xml?raw'
import typeParamRevNoAttribute from './fixtures/subscribe/subscribe-supervision-type-param-rev-no-attribute.xml?raw'
import typeParamRev from './fixtures/subscribe/subscribe-supervision-type-param-rev.xml?raw'
import typeReference from './fixtures/subscribe/subscribe-supervision-type-reference.xml?raw'
import supervision from './fixtures/subscribe/subscribe-supervision.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
function SUPERVISING(inst: string) {
	return `${SUBSCRIBER}//default:LN[@lnClass="LGOS"][@inst="${inst}"]`
}
function REFERENCE(inst: string) {
	return `${SUPERVISING(inst)}/default:DOI[@name="GoCBRef"]/default:DAI[@name="setSrcRef"]`
}
/** The `paramRev` value of the name plate of the logical node 0 of the logical device of S. */
function LN0_REVISION(value: string) {
	return `${SUBSCRIBER}//default:LN0/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="${value}"]`
}
function LGOS_REVISION(inst: string, value: string) {
	return `${SUPERVISING(inst)}/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="${value}"]`
}
const ANY_REFERENCE_VALUE = `${SUBSCRIBER}//default:DAI[@name="setSrcRef"]/default:Val[normalize-space(.)!=""]`
/** What every subscribe of a GOOSE or sampled value control block here also writes: the registration of S. */
const REGISTERED = [{ element: 'new IEDName', effect: 'created' }] as const
/** The revisions raised for the value written in `lgos1` of the fixtures: the LN0 of the device and the LGOS, by 10000. */
function RAISED(lgos: string) {
	return [
		{ val: 'rev-ln0', from: '1', to: '10001' },
		{ val: `rev-${lgos}`, from: '1', to: '10001' },
	]
}
const UNCHANGED_REVISIONS = [LN0_REVISION('1'), LGOS_REVISION('1', '1')]

/**
 * The supervision of a GOOSE or sampled value control block in the subscriber: the `setSrcRef` of its one free LGOS /
 * LSVS names the control block of the publisher; what is not assigned is listed as left to `implement`.
 */
describe('subscribe - the supervision of the subscriber', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'S holds one free LGOS → its setSrcRef names gcb of P by the IED name and instance of its logical device':
			{
				sourceXml: supervision,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
					supervisions: { assigned: ['dai-lgos1'], paramRevs: RAISED('lgos1') },
				},
				expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
			},
		'the logical device of gcb has an ldName → the value names it by that name, not S’s own': {
			sourceXml: ldName,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { assigned: ['dai-lgos1'], paramRevs: RAISED('lgos1') },
			},
			expectedQueries: [`${REFERENCE('1')}/default:Val[.="FUNC1/LLN0.gcb"]`],
		},
		'one free LSVS of S, a sampled value control block → its setSrcRef names smv of P': {
			sourceXml: sv,
			extRef: 'ext-general',
			controlBlock: SMV,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { assigned: ['dai-lsvs1'], paramRevs: RAISED('lsvs1') },
			},
			expectedQueries: [
				`${SUBSCRIBER}//default:LN[@lnClass="LSVS"]/default:DOI[@name="SvCBRef"]/default:DAI[@name="setSrcRef"]/default:Val[.="PLD0/LLN0.smv"]`,
			],
		},
		'the value is written → paramRev of the LN0 of the device and of the LGOS is raised by 10000': {
			sourceXml: supervision,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: {
					assigned: ['dai-lgos1'],
					paramRevs: RAISED('lgos1'),
				},
			},
			expectedQueries: [LN0_REVISION('10001'), LGOS_REVISION('1', '10001')],
			unexpectedQueries: [LN0_REVISION('1'), LGOS_REVISION('1', '1')],
		},
		'the free LGOS has no name plate → the value is written, no revision is raised': {
			sourceXml: noNamePlate,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { assigned: ['dai-lgos1'] },
			},
			expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
			unexpectedQueries: [`${SUBSCRIBER}//default:DAI[@name="paramRev"]`],
		},
		'the free LGOS holds an empty Val → that Val takes the value, no second one': {
			sourceXml: emptyValue,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { assigned: ['dai-lgos1'], paramRevs: RAISED('lgos1') },
			},
			expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
			unexpectedQueries: [`${REFERENCE('1')}/default:Val[2]`],
		},
		'S holds two free LGOS → none is written, both are listed as several free': {
			sourceXml: twoFree,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: {
					leftToImplement: [
						{ category: 'LGOS', why: 'several-free', candidates: ['lgos1', 'lgos2'] },
					],
				},
			},
			unexpectedQueries: [ANY_REFERENCE_VALUE],
			expectedQueries: UNCHANGED_REVISIONS,
		},
		'every LGOS of S names another control block → none free, listed, nothing written': {
			sourceXml: taken,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { leftToImplement: [{ category: 'LGOS', why: 'none-free', candidates: [] }] },
			},
			expectedQueries: [
				`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.other"]`,
				...UNCHANGED_REVISIONS,
			],
		},
		// the type gives the setSrcRef a value: every logical node of the type holds it, none is free
		'the type of the only LGOS gives its setSrcRef a value → not free, nothing written, nothing created':
			{
				sourceXml: typeReference,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
					supervisions: {
						leftToImplement: [{ category: 'LGOS', why: 'none-free', candidates: [] }],
					},
				},
				unexpectedQueries: [
					`${SUBSCRIBER}//default:LN[@lnClass="LGOS"][default:DOI[@name="GoCBRef"]]`,
				],
			},
		'S holds no LGOS → none free, listed': {
			sourceXml: none,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { leftToImplement: [{ category: 'LGOS', why: 'none-free', candidates: [] }] },
			},
		},
		// the LGOS holds its GoCBRef data object without a setSrcRef: its type has one
		'the LGOS of S holds a GoCBRef but no setSrcRef, its type has one → the setSrcRef is created with the value':
			{
				sourceXml: noReference,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
				},
				expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
				unexpectedQueries: [`${SUPERVISING('1')}/default:DOI[@name="GoCBRef"][2]`],
			},
		// the LGOS holds no GoCBRef at all: its type has one
		'the LGOS of S holds no GoCBRef, its type has one → the data object and its setSrcRef are created with the value':
			{
				sourceXml: noObject,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
				},
				expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
			},
		// the LGOS holds no GoCBRef and its type has none either
		'the LGOS of S holds no GoCBRef and its type has none → not free, nothing is created': {
			sourceXml: notInType,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { leftToImplement: [{ category: 'LGOS', why: 'none-free', candidates: [] }] },
			},
			unexpectedQueries: [`${SUPERVISING('1')}/default:DOI[@name="GoCBRef"]`],
		},
		// the name plate is only in the types: LN0 and LGOS state no paramRev themselves, the type gives 5
		'the revision is only in the type of the logical nodes → the name plate is created with the value raised by 10000':
			{
				sourceXml: typeParamRev,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
				},
				expectedQueries: [LN0_REVISION('10005'), LGOS_REVISION('1', '10005')],
			},
		// LN0 holds a NamPlt data object without paramRev, the type gives 5
		'the LN0 holds a NamPlt without paramRev, the type gives 5 → the paramRev is created in that NamPlt':
			{
				sourceXml: typeParamRevNoAttribute,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
				},
				expectedQueries: [LN0_REVISION('10005')],
				unexpectedQueries: [`${SUBSCRIBER}//default:LN0/default:DOI[@name="NamPlt"][2]`],
			},
		'gcb is supervised by an LGOS of S already, another LGOS is free → nothing written, nothing listed':
			{
				sourceXml: supervised,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: { bound: ['ext-general'], registrations: [...REGISTERED], supervisions: {} },
				expectedQueries: [
					`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`,
					...UNCHANGED_REVISIONS,
				],
				unexpectedQueries: [`${REFERENCE('2')}/default:Val`],
			},
		'the only free LGOS is in P, not in S → S has none free, P’s is left alone': {
			sourceXml: publisherOnly,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { leftToImplement: [{ category: 'LGOS', why: 'none-free', candidates: [] }] },
			},
			unexpectedQueries: ['//default:IED[@name="P"]//default:DAI[@name="setSrcRef"]/default:Val'],
		},
		'the setSrcRef of the only LGOS is read-only → not free, listed as not settable': {
			sourceXml: readOnly,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: {
					leftToImplement: [{ category: 'LGOS', why: 'not-settable', candidates: ['lgos1'] }],
				},
			},
			unexpectedQueries: [ANY_REFERENCE_VALUE],
			expectedQueries: UNCHANGED_REVISIONS,
		},
		'setSrcRef read-only by its type, the DAI saying nothing → listed as not settable': {
			sourceXml: readOnlyType,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: {
					leftToImplement: [{ category: 'LGOS', why: 'not-settable', candidates: ['lgos1'] }],
				},
			},
			unexpectedQueries: [ANY_REFERENCE_VALUE],
		},
		'setSrcRef read-only but its valImport is true → the system tool may write it, assigned': {
			sourceXml: imported,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [...REGISTERED],
				supervisions: { assigned: ['dai-lgos1'], paramRevs: RAISED('lgos1') },
			},
			expectedQueries: [`${REFERENCE('1')}/default:Val[.="PLD0/LLN0.gcb"]`],
		},
		'one LGOS read-only, one free and settable → the settable one is assigned, the other not mentioned':
			{
				sourceXml: oneSettable,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [...REGISTERED],
					supervisions: { assigned: ['dai-lgos2'], paramRevs: RAISED('lgos2') },
				},
				expectedQueries: [`${REFERENCE('2')}/default:Val[.="PLD0/LLN0.gcb"]`],
				unexpectedQueries: [`${REFERENCE('1')}/default:Val`],
			},
		'a report control block, S holds a free LGOS → no supervision, nothing listed, nothing written':
			{
				sourceXml: report,
				extRef: 'ext-general',
				controlBlock: RCB,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new ClientLN', effect: 'created' }],
					supervisions: {},
				},
				unexpectedQueries: [ANY_REFERENCE_VALUE],
				expectedQueries: UNCHANGED_REVISIONS,
			},
		'ext-general and its companion ext-q subscribed together → one supervision, one revision raise':
			{
				sourceXml: supervision,
				extRef: 'ext-general',
				controlBlock: GCB,
				result: {
					bound: ['ext-general', 'ext-q'],
					registrations: [...REGISTERED],
					supervisions: {
						assigned: ['dai-lgos1'],
						paramRevs: RAISED('lgos1'),
					},
				},
				expectedQueries: [LN0_REVISION('10001')],
			},
	}

	runSubscribeCases({ testCases })
})
