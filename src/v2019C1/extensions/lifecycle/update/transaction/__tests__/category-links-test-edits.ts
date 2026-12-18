import { toRef } from '@dialecte/core/helpers'

import { readAttribute } from '@/v2019C1/helpers'

import type { DocumentEdit } from './category-links-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { AnyTrackedRecord } from '@dialecte/core'

/** The reference of a record read without its tag known. */
function refOf(record: AnyTrackedRecord): Scl.Ref<Scl.ElementsOf> {
	return toRef(record) as Scl.Ref<Scl.ElementsOf>
}

/**
 * The variant selection of an instance: the variant that adds a function is not the one chosen, so the variant is
 * deleted with the reference that adds the function, and, when `deleteTheFunction` is set, the function itself and
 * every classification of it.
 */
export function leaveOutTheVariantsFunction(params: { deleteTheFunction: boolean }): DocumentEdit {
	return async function leaveOut({ query, tx }) {
		const [application] = await query.getRecordsByTagName('Application')
		if (!application) throw new Error('no application')
		const { FunctionalVariant: variants = [], FunctionalVariantRef: variantRefs = [] } =
			await query.any.findDescendants(application)
		for (const variant of variants) {
			if (readAttribute({ record: variant, name: 'name', defaults: 'none' }) === 'V2') {
				await tx.delete(refOf(variant))
			}
		}
		const ancestries = await query.any.findAncestorsOfEach(variantRefs)
		for (const [index] of variantRefs.entries()) {
			const functionRef = (ancestries[index] ?? []).find(
				(ancestor) => ancestor.tagName === 'FunctionRef',
			)
			if (!functionRef) continue
			const functionUuid = readAttribute({
				record: functionRef,
				name: 'functionUuid',
				defaults: 'none',
			})
			await tx.delete(refOf(functionRef))
			if (!params.deleteTheFunction) continue
			const [classifications, functions] = await Promise.all([
				query.any.findByAttributes({
					tagName: 'FunctionCatRef',
					attributes: { functionUuid: [functionUuid] },
				}),
				query.any.findByAttributes({ tagName: 'Function', attributes: { uuid: [functionUuid] } }),
			])
			for (const record of [...classifications, ...functions]) await tx.delete(refOf(record))
		}
	}
}

/** Renames the category or sub-category called `from` to `to`. */
export function renameCategoryNamed(params: {
	tagName: 'FunctionCategory' | 'SubCategory'
	from: string
	to: string
}): DocumentEdit {
	return async function rename({ query, tx }) {
		const categories = await query.getRecordsByTagName(params.tagName)
		for (const category of categories) {
			if (readAttribute({ record: category, name: 'name', defaults: 'none' }) === params.from) {
				await tx.update(category, { attributes: { name: params.to } })
			}
		}
	}
}

/** Deletes the category called `name` and every link naming it. */
export function deleteCategoryNamed(name: string): DocumentEdit {
	return async function deleteCategoryWithItsLinks({ query, tx }) {
		const categories = await query.getRecordsByTagName('FunctionCategory')
		for (const category of categories) {
			if (readAttribute({ record: category, name: 'name', defaults: 'none' }) !== name) continue
			const uuid = readAttribute({ record: category, name: 'uuid', defaults: 'none' })
			const links = await query.any.findByAttributes({
				tagName: 'FunctionCategoryRef',
				attributes: { functionCategoryUuid: [uuid] },
			})
			for (const link of links) await tx.delete(refOf(link))
			await tx.delete(refOf(category))
		}
	}
}

/** The instance's own link to the category PX of the project, which no link of the template names. */
export async function linkTheProjectsOwnCategoryPx({
	query,
	tx,
}: Parameters<DocumentEdit>[0]): Promise<void> {
	const [content] = await query.getRecordsByTagName('FunctionRoleContent')
	if (!content) throw new Error('no content')
	await tx.addChild(content, {
		tagName: 'FunctionCategoryRef',
		attributes: {
			functionCategory: 'S1/PX',
			functionCategoryUuid: 'a0000000-0000-4000-8000-000000000333',
		},
	})
}

/** Runs the edits one after the other. */
export function inSequence(...edits: DocumentEdit[]): DocumentEdit {
	return async function runAll(context) {
		for (const edit of edits) await edit(context)
	}
}

/** The newer template gains a link to the category CAT, which it already holds. */
export async function gainTheLinkToCat({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'FunctionRoleContent', id: 'content' },
		{
			tagName: 'FunctionCategoryRef',
			attributes: {
				functionCategory: 'TEMPLATE/CAT',
				functionCategoryUuid: 'a0000000-0000-4000-8000-000000000200',
			},
		},
	)
}

/** The newer template gains the function Ctl, which the category CAT2 classifies, and its link to CAT2. */
export async function gainTheSiblingAndItsLink({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'FunctionRoleContent', id: 'content' },
		{
			tagName: 'FunctionRef',
			attributes: {
				function: 'TEMPLATE/Ctl',
				functionUuid: 'a0000000-0000-4000-8000-000000000005',
			},
		},
	)
	await tx.addChild(
		{ tagName: 'FunctionRoleContent', id: 'content' },
		{
			tagName: 'FunctionCategoryRef',
			attributes: {
				functionCategory: 'TEMPLATE/CAT2',
				functionCategoryUuid: 'a0000000-0000-4000-8000-000000000201',
			},
		},
	)
}

/** The newer template makes the category CAT2 classify the function Prot, which the application already holds, and links CAT2. */
export async function gainCat2ForProtAndItsLink({
	tx,
}: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'FunctionCategory', id: 'category-2' },
		{
			tagName: 'FunctionCatRef',
			attributes: {
				function: 'TEMPLATE/Prot',
				functionUuid: 'a0000000-0000-4000-8000-000000000001',
			},
		},
	)
	await tx.addChild(
		{ tagName: 'FunctionRoleContent', id: 'content' },
		{
			tagName: 'FunctionCategoryRef',
			attributes: {
				functionCategory: 'TEMPLATE/CAT2',
				functionCategoryUuid: 'a0000000-0000-4000-8000-000000000201',
			},
		},
	)
}
