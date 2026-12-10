import type { InstanceReader } from './instance.types'
import type { FindScopeRootsParams, ScopeRecord } from './template-scope.types'

/**
 * The records of the containers a `within` scope names, each read once with its own tag. A root the document does not
 * hold is left out.
 */
export async function findScopeRoots(
	reader: InstanceReader,
	params: FindScopeRootsParams,
): Promise<ScopeRecord[]> {
	const { scope } = params
	if (scope.kind !== 'within') return []
	const records = await reader.any.getRecords([...scope.roots])
	return records.filter((record): record is ScopeRecord => record !== undefined)
}
