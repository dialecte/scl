/// <reference types="vite/client" />
import { updateFromSameFile } from './__tests__/update-same-template-test-steps'

import { describe, expect, it } from 'vitest'

import { withoutLeftOut } from '@/v2019C1/extensions/lifecycle/report/query/prune-left-out'

import type { DecisionGroup, InstanceDiff } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/same-template/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

const bay = { tagName: 'Bay', id: 'bay' } as const
const projectXml = FIXTURES['./fixtures/same-template/a-project-holding-one-empty-bay.xml'] ?? ''

describe('update from the same template - what already holds before the same-file fix', () => {
	it("a template renaming a placeholder's inputName while keeping its pLN, updated from that template → the old placeholder removed and the new one added", async () => {
		const update = await updateFromSameFile({
			verb: 'fsd',
			sourceXml:
				FIXTURES[
					'./fixtures/same-template/a-function-whose-logical-node-names-a-process-placeholder.xml'
				] ?? '',
			targetXml: projectXml,
			unitId: 'function',
			anchor: bay,
			editTemplate: async function renameTheInput({ query, tx }) {
				const [placeholder] = await query.getRecordsByTagName('SubscriberLNode')
				if (!placeholder) throw new Error('no placeholder')
				await tx.update(placeholder, { attributes: { inputName: 'Close' } })
			},
		})
		expect([...update.groups].sort()).toEqual(['added SubscriberLNode', 'removed SubscriberLNode'])
	})

	it("a behaviour description whose InputVar repeats the uuid of another LNode than its input's → refused when instantiated", async () => {
		await expect(
			updateFromSameFile({
				verb: 'fsd',
				sourceXml:
					FIXTURES[
						'./fixtures/same-template/a-function-whose-input-variable-repeats-another-logical-nodes-uuid.xml'
					] ?? '',
				targetXml: projectXml,
				unitId: 'function',
				anchor: bay,
			}),
		).rejects.toThrow('groups-together')
	})

	it('a report whose first placement leaves nothing out → returned as built, its primaries the objects of their nodes', () => {
		const child = {
			change: 'added',
			tagName: 'Function',
			children: [],
		} satisfies InstanceDiff['root']
		const root = {
			change: 'unchanged',
			tagName: 'Application',
			children: [child],
		} satisfies InstanceDiff['root']
		const group = {
			id: 'group-1',
			change: 'added',
			title: 'add Function',
			primary: child,
			companions: [],
			dependsOn: [],
			suggestedAction: 'accept',
		} satisfies DecisionGroup
		const instanceDiff = {
			root,
			groups: [group],
			summary: { added: 1, removed: 0, modified: 0, moved: 0, kept: 0 },
		} satisfies InstanceDiff
		for (const leaveOut of [undefined, new Set<string>()]) {
			const reported = withoutLeftOut({ instanceDiff, leaveOut })
			expect(reported).toBe(instanceDiff)
			expect(reported.groups[0]?.primary).toBe(reported.root.children[0])
		}
	})
})
