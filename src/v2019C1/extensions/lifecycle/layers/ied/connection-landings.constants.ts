/** Why a connection landing or left-out is refused (the `reason` of `CONNECTION_LANDING_REFUSED`). */
export const CONNECTION_LANDING_REFUSALS = [
	'name-taken',
	'not-a-subnetwork',
	'not-a-connection',
	'landed-and-left-out',
	'access-point-landed-twice',
	'types-differ',
] as const
