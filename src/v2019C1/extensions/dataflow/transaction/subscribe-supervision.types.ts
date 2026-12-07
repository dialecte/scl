import type { DataflowContext } from '../query/dataflow-context.types'
import type { SupervisionPlan } from '../query/plan-subscriber-supervision.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

export type WriteSupervisionParams = {
	tx: Core.Transaction<Config>
	context: DataflowContext
	plan: SupervisionPlan
}
