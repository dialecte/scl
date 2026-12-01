import { isIsdInstance } from './is-isd-instance'

import type { InstanceFileKind, InstanceFileKindParams } from './instance-file.types'

/**
 * The kind of instance file an IED is read from, when its file describes an IED of a project, keeping its identity
 * wherever it is placed: an ISD instance (an ISD whose IED is not named `SPECIFICATION`), or an IID. `undefined` for a
 * template file (a template ISD, an ICD) and any other.
 */
export function instanceFileKind(params: InstanceFileKindParams): InstanceFileKind | undefined {
	if (params.fileType === 'IID') return 'iid'
	return isIsdInstance(params) ? 'isd-instance' : undefined
}
