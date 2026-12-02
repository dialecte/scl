/// <reference types="vite/client" />

import RealIedInAProcessHoldingASubstationXml from './fixtures/icd-real-ied-in-a-process-holding-a-substation.xml?raw'
import RealIedInApplicationsAndRolesXml from './fixtures/icd-real-ied-in-applications-and-roles.xml?raw'
import RealIedInTwoSubstationsXml from './fixtures/icd-real-ied-in-two-substations.xml?raw'
import RealIedMappedAndConnectedXml from './fixtures/icd-real-ied-mapped-and-connected.xml?raw'
import RealIedOnABreakerWithPathsXml from './fixtures/icd-real-ied-on-a-breaker-with-paths.xml?raw'
import RealIedSupervisingByTypeDefaultXml from './fixtures/icd-real-ied-supervising-by-type-default.xml?raw'
import RealIedSupervisingControlBlocksXml from './fixtures/icd-real-ied-supervising-control-blocks.xml?raw'
import RealIedWithBindingsAndTiesXml from './fixtures/icd-real-ied-with-bindings-and-ties.xml?raw'
import RealIedOwnFixXml from './fixtures/ied-real-ied-own-fix.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { IcdExtractParams } from './ied.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The file name suggested, when it is not the IED Real's. */
	fileName?: string
	/** Warnings the result holds, each equal to one returned warning. */
	expectedWarnings?: Record<string, unknown>[]
}

const ICD = {
	fileType: 'ICD',
	iedRef: { tagName: 'IED', id: 'selected-ied' },
	tool: 'TEST',
	who: 'test',
} as const satisfies Omit<IcdExtractParams, 'sourceQuery'>

const emptyTarget = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-target"/>`

const template = '/default:SCL/default:IED[@name="TEMPLATE"]'

describe('extract IED as ICD - the device type of an implemented IED', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// Real: uuid, templateUuid on the IED, its LN PTRC and its input; PTRC is the LNode of F1 in B1, with a source ref on that input
		'Real -> IED TEMPLATE with new uuids and no lineage, its LNode naming TEMPLATE with the project identity':
			{
				sourceXml: RealIedMappedAndConnectedXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'/default:SCL/default:Header[@fileType="ICD"]',
					`${template}[string-length(@uuid)=36][not(@templateUuid)]`,
					`${template}//default:LN[@lnClass="PTRC"][string-length(@uuid)=36]`,
					'//default:Function[@name="F1"]/default:LNode[@iedName="TEMPLATE"][@lnClass="PTRC"][@uuid="80000000-0000-4000-8000-000000000001"][@templateUuid="81000000-0000-4000-8000-000000000001"][@lnUuid=//default:LN[@lnClass="PTRC"]/@uuid]',
					'//v2019C1:SourceRef[@extRefUuid=//default:ExtRef/@uuid]',
					'//v2019C1:LNodeSpecNaming[@sLnInst="9"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="Real"]',
					'//*[@iedName="Real"]',
					...[
						'20000000-0000-4000-8000-000000000001',
						'2a000000-0000-4000-8000-000000000001',
						'50000000-0000-4000-8000-000000000002',
						'70000000-0000-4000-8000-000000000001',
					].map((uuid) => `//@*[.="${uuid}"]`),
				],
			},
		// Real lists the file it came from and the project files it needs, owned by the project with the full right
		'Real holding project lists, an owner and a right -> none of them written, its original version kept':
			{
				sourceXml: RealIedMappedAndConnectedXml,
				targetXml: emptyTarget,
				expectedQueries: [`${template}[@originalSclVersion="2007"][@originalSclRevision="B"]`],
				unexpectedQueries: [
					'//default:IEDSourceFiles',
					'//default:MinRequestedSCDFiles',
					'//default:IED[@owner]',
					'//default:IED[@engRight]',
				],
			},
		// The substation part is S1 / V1 / B1, each alone of its tag
		'substation part with S1 alone -> the top level named TEMPLATE, the levels below keeping their names':
			{
				sourceXml: RealIedMappedAndConnectedXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'/default:SCL/default:Substation[@name="TEMPLATE"][@uuid="11000000-0000-4000-8000-000000000001"]/default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]/default:Function[@name="F1"]',
				],
				unexpectedQueries: ['//*[@name="S1"]'],
			},
		// Real on N1 with an address, a GSE with an address and a minimum time, a physical connection; Other on N1 too
		'Real connected with addresses -> its connection TEMPLATE on the new access point, no address, its physical connection and the GSE times kept, each address listed':
			{
				sourceXml: RealIedMappedAndConnectedXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:AccessPoint/@uuid]',
					'//default:ConnectedAP/default:GSE[@cbName="GooseOut"][@cbUuid=//default:GSEControl/@uuid]/default:MinTime',
					'//default:ConnectedAP[@iedName="TEMPLATE"]/default:PhysConn[@type="Connection"]',
				],
				unexpectedQueries: ['//default:Address', '//default:ConnectedAP[@iedName="Other"]'],
				expectedWarnings: [
					{
						code: 'address-not-carried',
						source: { tagName: 'ConnectedAP', id: 'connection-real' },
					},
					{ code: 'address-not-carried', source: { tagName: 'GSE', id: 'gse-real' } },
				],
			},
		// Real: inputs bound to Other and to itself with an internal address, two without one (bound to Other, naming nothing, each alone in its Inputs), an output bound to Other
		'inputs and outputs bound to Other or to Real itself -> each internal address kept without its source, the inputs without one removed with their Inputs, each said':
			{
				sourceXml: RealIedWithBindingsAndTiesXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//default:ExtRef[@intAddr="foreign"][not(@iedName)][not(@lnUuid)][not(@srcCBName)][not(@srcCBUuid)]',
					'//default:ExtRef[@intAddr="self"][not(@iedName)][not(@lnUuid)]',
					'//default:ExtCtrl[@intAddr="TripOut"][not(@iedName)][not(@lnUuid)]',
				],
				unexpectedQueries: [
					'//default:ExtRef[not(@intAddr)]',
					'//default:LN[@lnClass="GGIO"]/default:Inputs',
					'//default:LN[@lnClass="IHMI"]/default:Inputs',
				],
				expectedWarnings: [
					{
						code: 'input-removed',
						source: { tagName: 'ExtRef', id: 'extref-bound-without-address' },
						iedName: 'Other',
					},
					{ code: 'input-removed', source: { tagName: 'ExtRef', id: 'extref-naming-nothing' } },
					expect.objectContaining({
						code: 'input-unbound',
						source: { tagName: 'ExtRef', id: 'extref-foreign' },
					}),
					expect.objectContaining({
						code: 'input-unbound',
						source: { tagName: 'ExtRef', id: 'extref-self' },
					}),
				],
			},
		// Real: receivers naming Other and itself, a report client naming Other, an association and a key distribution entry naming Other, and ones naming Real
		'receivers, report client, association and key distribution entry naming Other -> left out and said, those naming Real itself kept naming TEMPLATE':
			{
				sourceXml: RealIedWithBindingsAndTiesXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//default:Association[@iedName="TEMPLATE"][@associationID="A2"]',
					'//default:KDC[@iedName="TEMPLATE"]',
				],
				unexpectedQueries: [
					'//default:IEDName',
					'//default:ClientLN',
					'//default:Association[@iedName="Other"]',
					'//default:KDC[@iedName="Other"]',
					'//*[@iedName="Real"]',
				],
				expectedWarnings: [
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'IEDName', id: 'iedname-other' },
						iedName: 'Other',
					},
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'IEDName', id: 'iedname-self' },
						iedName: 'Real',
					},
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'ClientLN', id: 'clientln-other' },
						iedName: 'Other',
					},
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'Association', id: 'association-other' },
						iedName: 'Other',
					},
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'KDC', id: 'kdc-other' },
						iedName: 'Other',
					},
				],
			},
		// Real supervises its own GOOSE block, one GOOSE block and one sampled value block of Other
		"supervisions of Real's own block and of blocks of Other -> the own one following the rename, those of Other cleared and said":
			{
				sourceXml: RealIedSupervisingControlBlocksXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//default:LN[@lnClass="LGOS"][@inst="1"]//default:Val[.="TEMPLATELD1/LLN0.GooseOut"]',
					'//default:LN[@lnClass="LGOS"][@inst="2"]//default:DAI[@name="setSrcRef"]/default:Val[.=""]',
					'//default:LN[@lnClass="LSVS"]//default:DAI[@name="setSrcRef"]/default:Val[.=""]',
				],
				unexpectedQueries: [
					'//default:Val[contains(., "Other")]',
					'//default:Val[contains(., "Real")]',
				],
				expectedWarnings: [
					{
						code: 'supervision-source-absent',
						source: { tagName: 'LN', id: expect.any(String) },
						reference: 'OtherOLD/LLN0.OtherGoose',
					},
					{
						code: 'supervision-source-absent',
						source: { tagName: 'LN', id: expect.any(String) },
						reference: 'OtherOLD/LLN0.OtherSv',
					},
				],
			},
		// QA1 of bay B1 holds an equipment function of Real; its terminal and CN1 name each other by the path S1/V1/B1/CN1
		'a connectivity node and a terminal under the renamed top level -> the paths and part names following, no S1 left':
			{
				sourceXml: RealIedOnABreakerWithPathsXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//default:ConnectivityNode[@name="CN1"][@pathName="TEMPLATE/V1/B1/CN1"]',
					'//default:Terminal[@connectivityNode="TEMPLATE/V1/B1/CN1"][@substationName="TEMPLATE"][@voltageLevelName="V1"][@bayName="B1"][@cNodeName="CN1"]',
				],
				unexpectedQueries: ['//@*[.="S1"]', '//@*[contains(., "S1/")]'],
			},
		// an application composes F1 (Real's LNode) and F3 (Other's), another composes F3 only, a role names F1 and F3
		'applications and allocation roles -> the application of F1 kept without its reference to F3, the application of F3 alone left out, the role naming F1 only':
			{
				sourceXml: RealIedInApplicationsAndRolesXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//v2019C1:Application[@name="Protection"]//v2019C1:FunctionRef[@function="TEMPLATE/V1/B1/F1"]',
					'//v2019C1:AllocationRole[@name="BayController"]/v2019C1:FunctionRef[@function="TEMPLATE/V1/B1/F1"]',
				],
				unexpectedQueries: [
					'//v2019C1:Application[@name="Remote"]',
					'//v2019C1:FunctionRef[contains(@function, "F3")]',
					'//default:Function[@name="F3"]',
				],
			},
		// the type of the supervising node of Real holds a default naming a block of Other
		'a supervision type default naming a block of Other -> written as the shared type holds it and told':
			{
				sourceXml: RealIedSupervisingByTypeDefaultXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'//default:DOType[@id="ORG_Type"]/default:DA[@name="setSrcRef"]/default:Val[.="OtherOLD/LLN0.OtherGoose"]',
				],
				expectedWarnings: [
					{
						code: 'supervision-default-not-cleared',
						source: { tagName: 'Val', id: expect.any(String) },
						reference: 'OtherOLD/LLN0.OtherGoose',
					},
				],
			},
		// S1 and S2 sit side by side at the top, each holding a function with an LNode of Real
		'two substations at the top -> both keeping their names, listed as not named': {
			sourceXml: RealIedInTwoSubstationsXml,
			targetXml: emptyTarget,
			expectedQueries: [
				'/default:SCL/default:Substation[@name="S1"]',
				'/default:SCL/default:Substation[@name="S2"]',
			],
			unexpectedQueries: ['//default:Substation[@name="TEMPLATE"]'],
			expectedWarnings: [
				{
					code: 'top-levels-not-named',
					levels: [
						{ tagName: 'Substation', id: 'substation-s1' },
						{ tagName: 'Substation', id: 'substation-s2' },
					],
				},
			],
		},
		// the process Plant holds the substation S1
		'process holding a substation -> only the process named TEMPLATE, the substation inside keeping its name':
			{
				sourceXml: RealIedInAProcessHoldingASubstationXml,
				targetXml: emptyTarget,
				expectedQueries: [
					'/default:SCL/default:Process[@name="TEMPLATE"]/default:Substation[@name="S1"]/default:Function[@name="F1"]',
				],
				unexpectedQueries: ['//default:Substation[@name="TEMPLATE"]', '//*[@name="Plant"]'],
			},
		// Selected is the project's own IED, fix right, owner the project, no substation part
		'own IED held with the fix right, no substation part -> IED TEMPLATE, its connection naming TEMPLATE, no right, owner or project list':
			{
				sourceXml: RealIedOwnFixXml,
				targetXml: emptyTarget,
				fileName: 'Selected.icd',
				expectedQueries: [
					'/default:SCL/default:IED[@name="TEMPLATE"]',
					'//default:ConnectedAP[@iedName="TEMPLATE"]',
				],
				unexpectedQueries: [
					'//*[@iedName="Selected"]',
					'//default:IED[@engRight or @owner]',
					'//default:MinRequestedSCDFiles',
					'//default:Substation',
				],
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const exported = target.transaction(async function exportIcd(tx) {
			return tx.lifecycle.extract.ied({ ...ICD, sourceQuery: source.query })
		})
		await expect(exported).resolves.toMatchObject({ fileName: testCase.fileName ?? 'Real.icd' })
		const { warnings } = await exported
		for (const warning of testCase.expectedWarnings ?? []) expect(warnings).toContainEqual(warning)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
