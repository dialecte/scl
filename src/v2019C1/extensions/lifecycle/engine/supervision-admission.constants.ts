import type { SupervisionAdmission } from './supervision-admission.types'

/** The reasons a supervision logical node of the project's own is removed by the device's `SupSubscription`. */
export const SUPERVISION_LIMIT_REASONS = [
	'supervision-not-admitted',
	'supervision-over-max',
] as const

/** Which `SupSubscription` attribute limits each class of supervision logical node. */
export const SUPERVISION_MAXIMUM_ATTRIBUTE = { LGOS: 'maxGo', LSVS: 'maxSv' } as const

/** No project logical node refused, none kept: what an update that does not read the device's limits holds. */
export const NO_SUPERVISION_ADMISSION: SupervisionAdmission = {
	refused: new Map(),
	keptLast: new Set(),
	findings: [],
}
