import isdTemplate from '../../integration/ied/fixtures/isd-template-of-a-bay-controller.xml?raw'
/// <reference types="vite/client" />
import {
	expectNothingOffered,
	updateFromSameFile,
} from './__tests__/update-same-template-test-steps'

import { describe, expect, it } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'

import type { DocumentEdit } from './__tests__/update-same-template-test-steps.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/same-template/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixture(name: string): string {
	const xml = FIXTURES[`./fixtures/same-template/${name}.xml`]
	if (xml === undefined) throw new Error(`no fixture ${name}`)
	return xml
}

const projectXml = fixture('a-project-holding-one-empty-bay')
const functionUnit = { verb: 'fsd', unitId: 'function', anchorId: 'bay' } as const

describe('update from the same template - a placeholder naming a logical node only', () => {
	it('a function holding a subscriber and a controlling placeholder, updated from its own file → nothing offered, the document unchanged', async () => {
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture(
				'a-function-holding-a-subscriber-and-a-controller-named-by-logical-node-only',
			),
			targetXml: projectXml,
		})
		expectNothingOffered(update)
	})

	it('an application whose function holds those placeholders, updated from its own file → nothing offered, the document unchanged', async () => {
		const update = await updateFromSameFile({
			unit: { verb: 'asd', unitId: 'application', anchorId: 'substation' },
			sourceXml: fixture(
				'an-application-whose-function-holds-a-subscriber-and-a-controller-named-by-logical-node-only',
			),
			targetXml: projectXml,
		})
		expectNothingOffered(update)
	})

	it('a project that named a process resource on both placeholders the template names none for → the resource kept, nothing offered', async () => {
		async function nameTheResource({ query, tx }: Parameters<DocumentEdit>[0]) {
			const [resource] = await query.getRecordsByTagName('ProcessResource')
			if (!resource) throw new Error('no process resource')
			const resourceUuid = readAttribute({ record: resource, name: 'uuid' })
			const placeholders = [
				...(await query.getRecordsByTagName('SubscriberLNode')),
				...(await query.getRecordsByTagName('ControllingLNode')),
			]
			for (const placeholder of placeholders) {
				await tx.update(placeholder, { attributes: { resourceUuid, resourceName: 'Prot/PR1' } })
			}
		}
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture('a-function-with-a-process-resource-and-placeholders-naming-none'),
			targetXml: projectXml,
			editProject: nameTheResource,
		})
		expectNothingOffered(update)
		expect(update.after.match(/resourceName="PR1"/g)).toHaveLength(2)
	})

	it('two placeholders of one name on one logical node → paired in order, each told of, nothing else offered', async () => {
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture('a-function-holding-two-identical-subscriber-placeholders'),
			targetXml: projectXml,
		})
		expect({
			groups: update.groups,
			operations: update.operations,
			error: update.error,
			unchanged: update.after === update.before,
			warnings: update.warnings,
		}).toEqual({
			groups: [],
			operations: 0,
			error: undefined,
			unchanged: true,
			warnings: ['identical-references-paired-in-order', 'identical-references-paired-in-order'],
		})
		expect(update.after.match(/SubscriberLNode/g)).toHaveLength(2)
	})

	it('two placeholders of one name on two logical nodes → told apart by the logical node, nothing offered', async () => {
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture(
				'a-function-holding-two-subscriber-placeholders-of-one-name-on-two-logical-nodes',
			),
			targetXml: projectXml,
		})
		expectNothingOffered(update)
	})

	it('a placeholder whose pLN changes in a newer template → the old one removed and the new one added, for either kind', async () => {
		async function changePLN({ query, tx }: Parameters<DocumentEdit>[0]) {
			const [subscriber] = await query.getRecordsByTagName('SubscriberLNode')
			const [controller] = await query.getRecordsByTagName('ControllingLNode')
			if (!subscriber || !controller) throw new Error('no placeholder')
			await tx.update(subscriber, { attributes: { pLN: 'XSWI' } })
			await tx.update(controller, { attributes: { pLN: 'ITCI' } })
		}
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture(
				'a-function-holding-a-subscriber-and-a-controller-named-by-logical-node-only',
			),
			targetXml: projectXml,
			editTemplate: changePLN,
		})
		expect([...update.groups].sort()).toEqual([
			'added ControllingLNode',
			'added SubscriberLNode',
			'removed ControllingLNode',
			'removed SubscriberLNode',
		])
	})

	it('two controlling placeholders of one name on one logical node → paired in order, each told of, nothing else offered', async () => {
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture('a-function-holding-two-identical-controlling-placeholders'),
			targetXml: projectXml,
		})
		expect({
			groups: update.groups,
			operations: update.operations,
			error: update.error,
			unchanged: update.after === update.before,
			warnings: update.warnings,
		}).toEqual({
			groups: [],
			operations: 0,
			error: undefined,
			unchanged: true,
			warnings: ['identical-references-paired-in-order', 'identical-references-paired-in-order'],
		})
	})

	it('two subscriber placeholders of one name, one naming a process resource and one naming none → told apart by the resource, nothing offered, no warning', async () => {
		const update = await updateFromSameFile({
			unit: functionUnit,
			sourceXml: fixture(
				'a-function-holding-two-identical-subscriber-placeholders-one-naming-a-resource',
			),
			targetXml: projectXml,
		})
		expectNothingOffered(update)
		expect(update.after.match(/SubscriberLNode/g)).toHaveLength(2)
	})

	it('an ISD whose logical node holds a placeholder, an IED updated from the same ISD → nothing offered', async () => {
		const placeholder =
			'<eIEC61850-6-100:DOS name="Op"><eIEC61850-6-100:DAS name="general"><eIEC61850-6-100:SubscriberLNode inputName="Trip" pLN="XCBR" service="GOOSE"/></eIEC61850-6-100:DAS></eIEC61850-6-100:DOS>'
		const update = await updateFromSameFile({
			unit: { verb: 'ied' },
			sourceXml: isdTemplate.replace(
				'sLnClass="PTOC" sLnInst="1"/>',
				`sLnClass="PTOC" sLnInst="1"/>${placeholder}`,
			),
			targetXml: projectXml,
		})
		expect(update.after.match(/SubscriberLNode/g)).toHaveLength(1)
		expectNothingOffered(update)
	})
})
