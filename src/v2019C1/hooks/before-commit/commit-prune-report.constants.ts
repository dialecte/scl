import { defineHookReport } from '@dialecte/core/helpers'

import { CHILDREN } from '@/v2019C1/definition/constants.generated'

import type { CommitPrune } from './commit-prune-report.types'

/** The tags of a data type a commit removes as unused: the children of a `DataTypeTemplates`, from the definition. */
export const DATA_TYPE_TAGS: ReadonlySet<string> = new Set(CHILDREN.DataTypeTemplates)

/**
 * The key `beforeCommit` hands the commit-prune report under, when the prepare asks for reports: read it with
 * `readHookReport({ reports: prepared.reports, key: COMMIT_PRUNE_REPORT })`. The key object is the report's identity.
 */
export const COMMIT_PRUNE_REPORT = defineHookReport<CommitPrune>({ name: 'commitPrune' })
