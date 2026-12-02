import asdNewerRevision from './fixtures/fork/asd-newer-revision.xml?raw'
import asdPreviousRevision from './fixtures/fork/asd-previous-revision.xml?raw'
import asdProject from './fixtures/fork/asd-project.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import { asd as updateAsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import { createSclTestProject, openSclDocument } from '@/v2019C1/test'

describe('asd fork: the previous revision it is given', () => {
	it('is refused by an update that is not a fork, a template update when none is said', async () => {
		const { project, source, target } = await createSclTestProject({
			sourceXml: asdNewerRevision,
			targetXml: asdProject,
		})
		if (!target) throw new Error('target required')
		const base = await openSclDocument({
			project,
			xml: asdPreviousRevision,
			label: 'previous revision',
		})

		const refused = target.document.transaction(async function updateWithBase(tx) {
			await updateAsd(tx, {
				sourceQuery: source.document.query,
				applicationRef: { tagName: 'Application', id: 'source-application' },
				targetParent: { tagName: 'Bay', id: 'project-bay' },
				// no scenario: a template update
				baseQuery: base.query,
			})
		})
		await expect(refused).rejects.toThrow()
		const refusedWith = await refused.catch((error: unknown) => error)
		const refusal = toDialecteError(refusedWith)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual({
			key: 'REVISION_BASE_WITHOUT_FORK',
			meta: { scenario: 'template', verb: 'asd' },
		})
	})
})
