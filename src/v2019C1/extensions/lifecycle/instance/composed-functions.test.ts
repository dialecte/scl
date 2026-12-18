import { findComposedFunctionRefs } from './composed-functions'

import { describe, expect, it } from 'vitest'

import * as scl from '@/v2019C1'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

/** The store reads the dev perf counters count: the application's subtree level by level, then the Functions by tag. */
const SUBTREE_READ = 'core::store::getMany'
const TAG_READ = 'core::store::getByTagName'

const TWO_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Ctl" functionUuid="f-2" ${id}="ref-1"/>
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="f-1" ${id}="ref-2"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const UNKNOWN_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Gone" functionUuid="nobody" ${id}="ref-1"/>
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Mon" functionUuid="f-3" ${id}="ref-2"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const TWICE_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="f-1" ${id}="ref-1"/>
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="f-1" ${id}="ref-2"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const NO_UUID_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef ${id}="ref-1"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const NOTHING_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const THREE_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="f-1" ${id}="ref-1"/>
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Ctl" functionUuid="f-2" ${id}="ref-2"/>
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Mon" functionUuid="f-3" ${id}="ref-3"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const ONE_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="TEMPLATE" ${id}="substation">
			<Private type="eIEC61850-6-100" ${id}="private">
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="a-1" ${id}="application">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="f-1" ${id}="ref-1"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level">
				<Bay name="TEMPLATE" ${id}="bay">
					<Function name="Prot" uuid="f-1" ${id}="prot"/>
					<Function name="Ctl" uuid="f-2" ${id}="ctl"/>
					<Function name="Mon" uuid="f-3" ${id}="mon"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

type ComposedTestCase = SclTest.BaseXmlTestCase & {
	/** The record ids of the functions the application composes, in order. */
	expectedIds: string[]
}

async function readComposedFunctions({
	source,
	testCase,
}: SclTest.ActParams<ComposedTestCase>): Promise<void> {
	const refs = await findComposedFunctionRefs(source.query, {
		tagName: 'Application',
		id: 'application',
	})
	expect(refs.map((ref) => ref.id)).toEqual(testCase.expectedIds)
}

describe('findComposedFunctionRefs - the functions an application composes', () => {
	const testCases: SclTest.TestCases<ComposedTestCase> = {
		'two composed functions → the refs come in the order their uuids first appear in the application':
			{
				sourceXml: TWO_XML,
				expectedIds: ['ctl', 'prot'],
			},
		'a functionUuid naming no Function → it is skipped': {
			sourceXml: UNKNOWN_XML,
			allowIncoherentReferences: 'the uuid naming no Function is what the case reads',
			expectedIds: ['mon'],
		},
		'the same uuid twice → one ref': {
			sourceXml: TWICE_XML,
			expectedIds: ['prot'],
		},
		'a FunctionRef with no functionUuid, named by path only → no ref': {
			sourceXml: NO_UUID_XML,
			allowIncoherentReferences: 'the reference names its function by no path and no uuid',
			expectedIds: [],
		},
		'an application composing nothing → no ref': {
			sourceXml: NOTHING_XML,
			expectedIds: [],
		},
	}

	runSclTestCases.withoutExport<ComposedTestCase>({ testCases, act: readComposedFunctions })
})

type ReadsTestCase = SclTest.BaseXmlTestCase & {
	/** The reads of the subtree (one per level) and of the Functions: they do not grow with the number of uuids. */
	expectedReads: { subtree: number; tag: number }
}

async function countTheReads({
	source,
	testCase,
}: SclTest.ActParams<ReadsTestCase>): Promise<void> {
	source.perf.reset()
	await findComposedFunctionRefs(source.query, { tagName: 'Application', id: 'application' })
	const report = source.perf.report()
	expect({
		subtree: report[SUBTREE_READ]?.count ?? 0,
		tag: report[TAG_READ]?.count ?? 0,
	}).toEqual(testCase.expectedReads)
}

describe('findComposedFunctionRefs - the reads', () => {
	const testCases: SclTest.TestCases<ReadsTestCase> = {
		'three uuids → one subtree read, level by level, and one tag read': {
			sourceXml: THREE_XML,
			expectedReads: { subtree: 4, tag: 1 },
		},
		'one uuid → the same reads as for three': {
			sourceXml: ONE_XML,
			expectedReads: { subtree: 4, tag: 1 },
		},
		'an application composing nothing → no tag read': {
			sourceXml: NOTHING_XML,
			expectedReads: { subtree: 3, tag: 0 },
		},
	}

	runSclTestCases.withoutExport<ReadsTestCase>({
		testCases,
		dev: { perf: true },
		act: countTheReads,
	})
})

describe('the package entry', () => {
	it('findComposedFunctionRefs → the package entry exports it', () => {
		expect(scl).toHaveProperty('findComposedFunctionRefs')
	})
})
