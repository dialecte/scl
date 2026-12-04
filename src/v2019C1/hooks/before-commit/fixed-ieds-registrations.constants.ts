/** Control blocks that hold the IEDName registrations of subscribers. */
export const IED_NAME_PARENTS: ReadonlySet<string> = new Set(['GSEControl', 'SampledValueControl'])

/** Schema default of RptEnabled@max: the instances a report control block holds. */
export const DEFAULT_MAX_CLIENTS = 1
