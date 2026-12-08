/** Why the engine leaves a record as it is: it sits in an IED with the `fix` engineering right. */
export const FIXED_IED_REASON = 'eng-right-fix'

/** Why publisher data stays in an IED with the `dataflow` engineering right. */
export const DATAFLOW_IED_REASON = 'eng-right-dataflow'

/** Why a data set of an IED received with the `dataflow` right stays as it is: one of its clients belongs to another project. */
export const DATA_SET_CLIENT_OF_OTHER_PROJECT_REASON = 'data-set-client-of-other-project'
