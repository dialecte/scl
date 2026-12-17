/// <reference types="vite/client" />
import { updateFromSameFile } from './__tests__/update-same-template-test-steps'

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

type Edit = Parameters<DocumentEdit>[0]

const projectXml = fixture('a-project-holding-one-empty-bay')
const functionUnit = { verb: 'fsd', unitId: 'function', anchorId: 'bay' } as const
const namingFirst = fixture(
	'a-function-with-two-process-resources-and-a-subscriber-naming-the-first',
)
const namingNone = fixture('a-function-with-two-process-resources-and-a-subscriber-naming-none')

/** The uuid of the process resource named `name` in a document. */
async function resourceUuidOf(params: { edit: Edit; name: string }): Promise<string> {
	const resources = await params.edit.query.getRecordsByTagName('ProcessResource')
	const resource = resources.find(
		(record) => readAttribute({ record, name: 'name' }) === params.name,
	)
	if (!resource) throw new Error(`no process resource ${params.name}`)
	return readAttribute({ record: resource, name: 'uuid' })
}

/** Gives the document's subscriber placeholder the process resource `name`, or none. */
async function nameTheResource(params: { edit: Edit; name: string | undefined }): Promise<void> {
	const { edit, name } = params
	const [placeholder] = await edit.query.getRecordsByTagName('SubscriberLNode')
	if (!placeholder) throw new Error('no placeholder')
	const resourceUuid = name ? await resourceUuidOf({ edit, name }) : undefined
	await edit.tx.update(placeholder, {
		attributes: { resourceUuid, resourceName: name ? `Prot/${name}` : undefined },
	})
}

/** Updates a function from its own file after an edit, and reads the groups it reports. */
async function groupsAfter(params: {
	sourceXml: string
	editProject?: DocumentEdit
	editTemplate?: DocumentEdit
}) {
	const update = await updateFromSameFile({
		unit: functionUnit,
		targetXml: projectXml,
		...params,
	})
	return { ...update, groups: [...update.groups].sort() }
}

const REMOVED_AND_ADDED = ['added SubscriberLNode', 'removed SubscriberLNode']

describe('update from the same template - what stays as it is for a placeholder naming a resource', () => {
	it('a project that re-pointed or cleared the resource, or a template that newly names or moves one → the placeholder removed and added', async () => {
		const repointed = await groupsAfter({
			sourceXml: namingFirst,
			editProject: (edit) => nameTheResource({ edit, name: 'PR2' }),
		})
		expect(repointed.groups).toEqual(REMOVED_AND_ADDED)
		const cleared = await groupsAfter({
			sourceXml: namingFirst,
			editProject: (edit) => nameTheResource({ edit, name: undefined }),
		})
		expect(cleared.groups).toEqual(REMOVED_AND_ADDED)
		const newlyNamed = await groupsAfter({
			sourceXml: namingNone,
			editTemplate: (edit) => nameTheResource({ edit, name: 'PR1' }),
		})
		expect(newlyNamed.groups).toEqual(REMOVED_AND_ADDED)
		const moved = await groupsAfter({
			sourceXml: namingFirst,
			editTemplate: (edit) => nameTheResource({ edit, name: 'PR2' }),
		})
		expect(moved.groups).toEqual(REMOVED_AND_ADDED)
	})

	it('a newer template that clears the resource → no group, the project keeps its resource', async () => {
		const update = await groupsAfter({
			sourceXml: namingFirst,
			editTemplate: (edit) => nameTheResource({ edit, name: undefined }),
		})
		expect(update.groups).toEqual([])
		expect(update.after).toContain('resourceName="PR1"')
	})
})

describe('update from the same template - what stays as it is for a controlling placeholder naming a resource', () => {
	const controllerNamingFirst = fixture(
		'a-function-with-two-process-resources-and-a-controller-naming-the-first',
	)

	/** Gives the document's controlling placeholder the process resource `name`, or none. */
	async function nameTheControllerResource(params: {
		edit: Edit
		name: string | undefined
	}): Promise<void> {
		const { edit, name } = params
		const [placeholder] = await edit.query.getRecordsByTagName('ControllingLNode')
		if (!placeholder) throw new Error('no placeholder')
		const resourceUuid = name ? await resourceUuidOf({ edit, name }) : undefined
		await edit.tx.update(placeholder, {
			attributes: { resourceUuid, resourceName: name ? `Prot/${name}` : undefined },
		})
	}

	it('a project that re-pointed the resource → the placeholder removed and added; a newer template that clears it → no group, the project keeps its resource', async () => {
		const repointed = await groupsAfter({
			sourceXml: controllerNamingFirst,
			editProject: (edit) => nameTheControllerResource({ edit, name: 'PR2' }),
		})
		expect(repointed.groups).toEqual(['added ControllingLNode', 'removed ControllingLNode'])
		const cleared = await groupsAfter({
			sourceXml: controllerNamingFirst,
			editTemplate: (edit) => nameTheControllerResource({ edit, name: undefined }),
		})
		expect(cleared.groups).toEqual([])
		expect(cleared.after).toContain('resourceName="PR1"')
	})
})

describe('update from the same template - what stays as it is for a data object naming a path', () => {
	async function renamePath(params: { edit: Edit; path: string | undefined }): Promise<void> {
		const [object] = await params.edit.query.getRecordsByTagName('DOS')
		if (!object) throw new Error('no data object')
		await params.edit.tx.update(object, { attributes: { mappedDoName: params.path } })
	}

	it('a project that changed or cleared the path, or a newer template that gives one → paired by name, no second data object', async () => {
		const withPath = fixture('a-function-whose-data-object-names-a-path')
		const changed = await groupsAfter({
			sourceXml: withPath,
			editProject: (edit) => renamePath({ edit, path: 'IEDB/LD1/PTOC1.Op' }),
		})
		expect(changed.groups).toEqual([])
		const cleared = await groupsAfter({
			sourceXml: withPath,
			editProject: (edit) => renamePath({ edit, path: undefined }),
		})
		expect(cleared.groups).toEqual([])
		const given = await groupsAfter({
			sourceXml: fixture('a-function-whose-data-object-names-no-path'),
			editTemplate: (edit) => renamePath({ edit, path: 'IEDA/LD1/PTOC1.Op' }),
		})
		expect(given.groups).toEqual([])
		for (const update of [changed, cleared, given]) {
			expect(update.after.match(/<[^>]*:DOS /g)).toHaveLength(1)
		}
	})

	it('two data objects sharing one path, the project deleting the first → the first added back by its name, the second kept', async () => {
		const update = await groupsAfter({
			sourceXml: fixture('a-function-with-two-data-objects-sharing-one-path'),
			editProject: async function deleteTheFirst({ query, tx }) {
				const objects = await query.getRecordsByTagName('DOS')
				const first = objects.find((record) => readAttribute({ record, name: 'name' }) === 'Str')
				if (!first) throw new Error('no data object Str')
				await tx.delete(first)
			},
		})
		expect(update.groups).toEqual(['added DOS'])
		expect(update.after.match(/<[^>]*:DOS /g)).toHaveLength(2)
	})
})
