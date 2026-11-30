import { findMappingPolicy } from './mapping-policies'
import { resolveMapping } from './resolve-mapping'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { CopyMappingScope, DecisionMapping, ResolvedMapping } from './mapping.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const categoryRef = { tagName: 'FunctionCategory', id: 'category-s' } as Scl.Ref<'FunctionCategory'>
const substationRef = { tagName: 'Substation', id: 'substation-t' } as Scl.Ref<'Substation'>

const sourceXml = /* xml */ `
	<SCL ${ns} ${id}="fsd">
		<Substation name="TEMPLATE" uuid="substation-source-uuid" ${id}="substation-s">
			<Private type="eIEC61850-6-100" ${id}="private-s">
				<eIEC61850-6-100:FunctionCategory name="MEASUREMENT" uuid="category-source-uuid" ${id}="category-s"/>
			</Private>
		</Substation>
	</SCL>
`

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	expected: Omit<ResolvedMapping, 'existing'> & { existing?: string }
}

describe('resolveMapping — where a shared element of the template lands', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'two project categories made from it, renamed since → neither picked, the consumer chooses': {
			sourceXml,
			targetXml: /* xml */ `
				<SCL ${ns} ${id}="scd">
					<Substation name="S1" ${id}="substation-t">
						<Private type="eIEC61850-6-100" ${id}="private-t">
							<eIEC61850-6-100:FunctionCategory name="A" uuid="a-uuid" templateUuid="category-source-uuid" ${id}="a"/>
							<eIEC61850-6-100:FunctionCategory name="B" uuid="b-uuid" templateUuid="category-source-uuid" ${id}="b"/>
						</Private>
					</Substation>
				</SCL>
			`,
			expected: {
				reason: 'lineage',
				ambiguous: true,
				locked: false,
				projectOwned: false,
				undecided: true,
			},
		},
		'two project categories of its name → neither picked, the consumer chooses': {
			allowInvalidFixture: {
				reason: 'two project categories of one name: the case reads that neither is picked',
				violations: [{ check: 'uniqueness', code: 'uniqueChildNameInSubstation' }],
			},
			sourceXml,
			targetXml: /* xml */ `
				<SCL ${ns} ${id}="scd">
					<Substation name="S1" ${id}="substation-t">
						<Private type="eIEC61850-6-100" ${id}="private-t">
							<eIEC61850-6-100:FunctionCategory name="MEASUREMENT" uuid="a-uuid" ${id}="a"/>
							<eIEC61850-6-100:FunctionCategory name="MEASUREMENT" uuid="b-uuid" ${id}="b"/>
						</Private>
					</Substation>
				</SCL>
			`,
			expected: {
				reason: 'name',
				ambiguous: true,
				locked: false,
				projectOwned: false,
				undecided: true,
			},
		},
		'one project category of its name → mapped onto it, the project own': {
			sourceXml,
			targetXml: /* xml */ `
				<SCL ${ns} ${id}="scd">
					<Substation name="S1" ${id}="substation-t">
						<Private type="eIEC61850-6-100" ${id}="private-t">
							<eIEC61850-6-100:FunctionCategory name="MEASUREMENT" uuid="a-uuid" ${id}="a"/>
						</Private>
					</Substation>
				</SCL>
			`,
			expected: {
				existing: 'a',
				reason: 'name',
				ambiguous: false,
				locked: false,
				projectOwned: true,
				undecided: false,
			},
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const policy = findMappingPolicy('FunctionCategory')
		if (!policy) throw new Error('a category is a shared element')
		const { existing, ...resolved } = await resolveMapping(target.query, {
			sourceQuery: source.query,
			sourceRef: categoryRef,
			policy,
			// the template's substation, holding the category, lands on the project's
			landings: [{ sourceUuid: 'substation-source-uuid', target: substationRef }],
		})
		expect({ ...resolved, ...(existing ? { existing: existing.id } : {}) }).toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// a-copy-in-one-document: S1/VL1/B1 holds C1 (c1) and F1 (f1, holding SF1); S1/VL1/B2 holds its own C1 (c2)
const documentXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Substation name="S1" ${id}="s1">
			<VoltageLevel name="VL1" ${id}="vl1">
				<Bay name="B1" ${id}="b1">
					<Private type="eIEC61850-6-100" ${id}="b1-private">
						<eIEC61850-6-100:FunctionCategory name="C1" uuid="c1" ${id}="c1">
							<eIEC61850-6-100:FunctionCatRef function="S1/VL1/B1/F1" functionUuid="f1" ${id}="c1-f1"/>
						</eIEC61850-6-100:FunctionCategory>
					</Private>
					<Function name="F1" uuid="f1" ${id}="f1">
						<SubFunction name="SF1" uuid="sf1" ${id}="sf1"/>
					</Function>
				</Bay>
				<Bay name="B2" ${id}="b2">
					<Private type="eIEC61850-6-100" ${id}="b2-private">
						<eIEC61850-6-100:FunctionCategory name="C1" uuid="c2" ${id}="c2"/>
					</Private>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

type CopyMappingCase = SclTest.BaseXmlTestCase & {
	copy?: CopyMappingScope
	decision?: DecisionMapping
	expected: Omit<ResolvedMapping, 'existing'> & { existing?: string }
}

const C1 = { tagName: 'FunctionCategory', id: 'c1' } as Scl.Ref<'FunctionCategory'>
const C2 = { tagName: 'FunctionCategory', id: 'c2' } as Scl.Ref<'FunctionCategory'>
const COPY_OF_F1 = new Set(['f1'])
const LOCKED_ON_C1 = {
	existing: 'c1',
	reason: 'lineage',
	ambiguous: false,
	locked: true,
	projectOwned: false,
	undecided: false,
} as const
const CHOICE_ON_C1 = { ...LOCKED_ON_C1, locked: false } as const

// A copy inside one document reuses the category it is classified by: landing inside the level holding it, the category
// is the copy's own (locked, before any choice); landing outside it, a choice pre-selected on it, as today.
describe('resolveMapping — a copy inside one document', () => {
	const testCases: SclTest.TestCases<CopyMappingCase> = {
		// C1 sits in B1; the copy of F1 lands in B1
		'F1 copied beside itself in B1 → C1 itself, locked': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['b1'] },
			expected: LOCKED_ON_C1,
		},
		// SF1 sits in F1, in B1
		'F1 copied under its own SF1 → C1 itself, locked': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['sf1'] },
			expected: LOCKED_ON_C1,
		},
		// the consumer chose B2's C1
		'F1 copied beside itself in B1, the consumer choosing c2 → C1 itself, locked: the element beats the choice':
			{
				sourceXml: documentXml,
				copy: { rootIds: COPY_OF_F1, landingIds: ['b1'] },
				decision: { existing: C2 },
				expected: LOCKED_ON_C1,
			},
		// B2 is outside B1
		'F1 copied to B2 → C1 pre-selected, a choice': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['b2'] },
			expected: CHOICE_ON_C1,
		},
		// VL1 holds B1: above the level holding C1
		'F1 copied to VL1 → C1 pre-selected, a choice': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['vl1'] },
			expected: CHOICE_ON_C1,
		},
		// one landing inside B1, one outside
		'copied roots landing in B1 and B2 → C1 pre-selected, a choice': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['b1', 'b2'] },
			expected: CHOICE_ON_C1,
		},
		'F1 copied to B2, the consumer choosing c2 → c2, as chosen': {
			sourceXml: documentXml,
			copy: { rootIds: COPY_OF_F1, landingIds: ['b2'] },
			decision: { existing: C2 },
			expected: {
				existing: 'c2',
				reason: 'decision',
				ambiguous: false,
				locked: false,
				projectOwned: true,
				undecided: false,
			},
		},
		'no copy → C1 by its uuid, a choice': {
			sourceXml: documentXml,
			expected: CHOICE_ON_C1,
		},
		// a copy of B1 copies C1 with it
		'B1 copied into VL1 → C1 inside the copied root: a choice, as today': {
			sourceXml: documentXml,
			copy: { rootIds: new Set(['b1']), landingIds: ['vl1'] },
			expected: CHOICE_ON_C1,
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<CopyMappingCase>): Promise<void> {
		const policy = findMappingPolicy('FunctionCategory')
		if (!policy) throw new Error('a category is a shared element')
		const { existing, ...resolved } = await resolveMapping(source.query, {
			sourceQuery: source.query,
			sourceRef: C1,
			policy,
			matchKey: 'uuid',
			landings: [],
			decision: testCase.decision,
			copy: testCase.copy,
		})
		expect({ ...resolved, ...(existing ? { existing: existing.id } : {}) }).toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
