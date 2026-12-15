import { projectSubNetworks } from './connection-landings-test-steps'
import icdAp1OnW1AndW2 from './fixtures/icd-p1-ap1-on-w1-and-w2.xml?raw'
import icdThreeAccessPoints from './fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingDefaultSubnet from './fixtures/project-west-holding-default-subnet.xml?raw'
import projectHoldingW1AndDefaultSubnet from './fixtures/project-west-holding-w1-and-default-subnet.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { LandingChoice } from './connection-landings-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** The landing a refusal row gives: as `LandingChoice`, or a subnetwork of the file itself (no project one). */
type RefusalChoice = LandingChoice | { inSource: { name: string } }

type RefusalCase = SclTest.BaseXmlTestCase & {
	/** The landings, by the key of the source id they land: "AP1 on W1" is the connection of AP1 under the file's W1. */
	landings: Record<string, RefusalChoice>
	/** The keys of the connections left out. */
	leftOut: string[]
	/** The refusal: its reason and what it names. */
	expected: { reason: string; meta: Record<string, unknown> }
}

const anyId = expect.any(String)

// A landing the file cannot have is refused before anything is written, whatever else the placement holds.
describe('tx.lifecycle.instantiate.ied - the connections of a placed IED, a landing refused', () => {
	const testCases: SclTest.TestCases<RefusalCase> = {
		'AP1 created on W1, the project holding W1 → refused name-taken, nothing staged': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingW1AndDefaultSubnet,
			landings: { 'AP1 on W1': { create: { name: 'W1' } } },
			leftOut: [],
			expected: {
				reason: 'name-taken',
				meta: { connection: { id: anyId }, subNetwork: { name: 'W1' } },
			},
		},
		'AP1 landed on the subnetwork W1 of the file, which the project does not hold → refused not-a-subnetwork, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: { 'AP1 on W1': { inSource: { name: 'W1' } } },
				leftOut: [],
				expected: {
					reason: 'not-a-subnetwork',
					meta: {
						connection: { id: anyId },
						subNetwork: { tagName: 'SubNetwork', id: anyId },
					},
				},
			},
		'the file W1 itself landed on Default_Subnet, no connection → refused not-a-connection, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: { 'subnetwork W1': { existing: { name: 'Default_Subnet' } } },
				leftOut: [],
				expected: { reason: 'not-a-connection', meta: { connection: { id: anyId } } },
			},
		'AP1 landed on Default_Subnet and left out → refused landed-and-left-out, nothing staged': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingDefaultSubnet,
			landings: { 'AP1 on W1': { existing: { name: 'Default_Subnet' } } },
			leftOut: ['AP1 on W1'],
			expected: { reason: 'landed-and-left-out', meta: { connection: { id: anyId } } },
		},
		'AP1 and AP3 created on one name, W1 and PB1 of two types → refused types-differ, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: {
					'AP1 on W1': { create: { name: 'Mixed' } },
					'AP3 on PB1': { create: { name: 'Mixed' } },
				},
				leftOut: [],
				expected: { reason: 'types-differ', meta: { subNetwork: { name: 'Mixed' } } },
			},
		'AP1 of the 8-MMS W1 created on PB1, the IP subnetwork of the file → refused types-differ, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: { 'AP1 on W1': { create: { name: 'PB1' } } },
				leftOut: [],
				expected: { reason: 'types-differ', meta: { subNetwork: { name: 'PB1' } } },
			},
		'AP1 on W1 and on W2 both landed on Default_Subnet → refused access-point-landed-twice, nothing staged':
			{
				sourceXml: icdAp1OnW1AndW2,
				targetXml: projectHoldingDefaultSubnet,
				landings: {
					'AP1 on W1': { existing: { name: 'Default_Subnet' } },
					'AP1 on W2': { existing: { name: 'Default_Subnet' } },
				},
				leftOut: [],
				expected: {
					reason: 'access-point-landed-twice',
					meta: {
						connection: { id: anyId },
						subNetwork: { tagName: 'SubNetwork', id: anyId },
					},
				},
			},
		'AP1 on W2 landed on the project W1 while AP1 on W1 defaults into it → refused access-point-landed-twice, nothing staged':
			{
				sourceXml: icdAp1OnW1AndW2,
				targetXml: projectHoldingW1AndDefaultSubnet,
				landings: { 'AP1 on W2': { existing: { name: 'W1' } } },
				leftOut: [],
				expected: {
					reason: 'access-point-landed-twice',
					meta: {
						connection: { id: anyId },
						subNetwork: { tagName: 'SubNetwork', id: anyId },
					},
				},
			},
	}

	async function act(params: SclTest.ActParams<RefusalCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const sourceIds = await sourceIdsByKey({ sourceQuery })
		const subNetworks = await projectSubNetworks({ targetQuery: target.query })
		const connectionLandings = new Map(
			Object.entries(testCase.landings).map(([key, choice]) => [
				idOfKey({ sourceIds, key }),
				refusalLanding({ choice, sourceIds, subNetworks }),
			]),
		)
		const leftOut = new Set(testCase.leftOut.map((key) => idOfKey({ sourceIds, key })))
		// built through a variable: the options are not yet on the verb's parameters
		const placeParams = {
			sourceQuery,
			iedRef,
			anchor,
			fileType: 'ICD',
			connectionLandings,
			leftOut,
		} as const
		const outcome = await target.transaction(async function placeRefused(tx) {
			const refusal = await tx.lifecycle.instantiate.ied(placeParams).then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
			return { refusal, staged: tx.getStagedOperations().length }
		})
		expect({
			key: outcome.refusal?.key,
			meta: outcome.refusal?.meta,
			staged: outcome.staged,
		}).toEqual({
			key: 'CONNECTION_LANDING_REFUSED',
			meta: { reason: testCase.expected.reason, ...testCase.expected.meta },
			staged: 0,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The record ids of the source, by key: "AP1 on W1" for a connection, "subnetwork W1" for a subnetwork of the file. */
async function sourceIdsByKey(params: {
	sourceQuery: Core.Query<Config>
}): Promise<Map<string, Scl.Ref<'ConnectedAP' | 'SubNetwork'>>> {
	const { sourceQuery } = params
	const subNetworks = await sourceQuery.getRecordsByTagName('SubNetwork')
	const connections = await sourceQuery.getRecordsByTagName('ConnectedAP')
	const names = new Map(
		subNetworks.map((record) => [record.id, readAttribute({ record, name: 'name' }) ?? '']),
	)
	return new Map<string, Scl.Ref<'ConnectedAP' | 'SubNetwork'>>([
		...subNetworks.map(
			(record) =>
				[`subnetwork ${names.get(record.id)}`, { tagName: 'SubNetwork', id: record.id }] as const,
		),
		...connections.map(
			(record) =>
				[
					`${readAttribute({ record, name: 'apName' })} on ${names.get(record.parent?.id ?? '')}`,
					{ tagName: 'ConnectedAP', id: record.id },
				] as const,
		),
	])
}

/** The record id a key of a refusal row names. */
function idOfKey(params: {
	sourceIds: Map<string, Scl.Ref<'ConnectedAP' | 'SubNetwork'>>
	key: string
}): string {
	return params.sourceIds.get(params.key)?.id ?? expect.fail(`the source holds no ${params.key}`)
}

/** The landing a refusal row gives, a subnetwork of the file read as a ref of the project. */
function refusalLanding(params: {
	choice: RefusalChoice
	sourceIds: Map<string, Scl.Ref<'ConnectedAP' | 'SubNetwork'>>
	subNetworks: Map<string, Scl.Ref<'SubNetwork'>>
}) {
	const { choice, sourceIds, subNetworks } = params
	if ('create' in choice) return choice
	if ('inSource' in choice) {
		return {
			existing: {
				tagName: 'SubNetwork',
				id: idOfKey({ sourceIds, key: `subnetwork ${choice.inSource.name}` }),
			} as const,
		}
	}
	return {
		existing:
			subNetworks.get(choice.existing.name) ??
			expect.fail(`the project holds no ${choice.existing.name}`),
	}
}
