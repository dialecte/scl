import { readSourceLevels } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-primary-placement'

import type { Config, Scl } from '@/v2019C1/config'
import type { SourceLevel } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-primary-placement.types'
import type * as Core from '@dialecte/core'

/**
 * What the placement of an Application reads the levels of, the one answer for every reader (the copy's landing and its
 * report, the copy's fit check, a move): the Application, then the functions that travel with it. The level the
 * Application itself sits on is one of the rows, so a function below it lands on the mirror of its own level.
 */
export function applicationPrimaryRefs(params: {
	applicationRef: Scl.Ref<'Application'>
	/** The functions that travel with it: all it composes for a copy, those not shared for a move. */
	functionRefs: readonly Scl.Ref<Scl.ElementsOf>[]
}): Scl.Ref<Scl.ElementsOf>[] {
	return [params.applicationRef, ...params.functionRefs]
}

/**
 * The levels the Application and its functions sit on in the source, read once: the one definition of the rows of a
 * placement by source levels, for the copy's landing and its fit check, the report and a move.
 */
export async function readApplicationSourceLevels(params: {
	sourceQuery: Core.Query<Config>
	applicationRef: Scl.Ref<'Application'>
	functionRefs: readonly Scl.Ref<Scl.ElementsOf>[]
}): Promise<SourceLevel[]> {
	const { sourceQuery, applicationRef, functionRefs } = params
	return readSourceLevels({
		sourceQuery,
		primaryRefs: applicationPrimaryRefs({ applicationRef, functionRefs }),
	})
}
