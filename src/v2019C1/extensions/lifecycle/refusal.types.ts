import type { SCL_ERRORS } from '@/v2019C1/errors'

/** The errors a lifecycle verb refuses its inputs with before anything is read further, as a refusal names them. */
export type LifecycleRefusalCode = Extract<
	keyof typeof SCL_ERRORS,
	'NOT_A_VERSION_OF_FILE' | 'OPTION_NOT_AVAILABLE' | 'TARGET_INSTANCE_REQUIRED'
>

/**
 * Why a lifecycle operation is refused, one word per situation:
 *  - `other-file` / `other-ied`: a fork on an open ISD of a file that is not a version of it (`NOT_A_VERSION_OF_FILE`),
 *    `other-ied` for an ISD, or for an update from an IID of another IED the project holds;
 *  - `other-device`: a fork on an open ICD of an edition without file identity whose IED is of another manufacturer or
 *    type, or names neither, or an update from an IID whose IED is of another device than the IED it names
 *    (`NOT_A_VERSION_OF_FILE`);
 *  - `other-name`: an update from an IID whose IED carries another uuid and another name than the IED it names
 *    (`NOT_A_VERSION_OF_FILE`);
 *  - `target-holds-one-ied`: an IED placed into an open ICD, which holds exactly one IED (`OPTION_NOT_AVAILABLE`);
 *  - `source-extension`: a source file of an extension the operation does not read (`OPTION_NOT_AVAILABLE`);
 *  - `source-not-read`: an IED read from an SCD (`OPTION_NOT_AVAILABLE`);
 *  - `instance-file-not-fork`: the IED of an instance file (an ISD instance, an IID) placed other than as a fork
 *    (`OPTION_NOT_AVAILABLE`);
 *  - `already-in-project`: the project already holds the IED, or an element of its specification by uuid
 *    (`OPTION_NOT_AVAILABLE`);
 *  - `source-not-updated`: an update of an IED placed from another file than an ISD or an ICD (`OPTION_NOT_AVAILABLE`);
 *  - `no-instance` / `not-an-instance` / `several-instances`: an update that does not start from one instance the
 *    project holds (`TARGET_INSTANCE_REQUIRED`). For a template update of an SSD, `no-instance` may carry
 *    `meta.instanceAbove`, the project element the start sits below (the level, or the substation, an earlier
 *    placement made): where the instance sits, not a start to choose. `several-instances` of a template of several
 *    units carries `meta.instances`, every unit placed twice under one parent, units in template order, instances in
 *    document order: for an IED a list to pick from, for an SSD what is in the way, not a picker (naming one as
 *    `targetInstance` is no way out: keep one placement, or one per voltage level);
 *  - `no-lineage`: an update started from a real IED placed from a file of the source's type that carries no lineage,
 *    a copy of the device (`TARGET_INSTANCE_REQUIRED`);
 *  - `ied-frozen`: an update of an IED holding the `fix` or `dataflow` engineering right (`OPTION_NOT_AVAILABLE`);
 *  - `copy-not-offered`: a copy from another document, with another verb than fsd / asd, of another root, merged onto
 *    the functions it composes, or asked to create a level for a row (`OPTION_NOT_AVAILABLE`);
 *  - `ied-shared` / `ied-not-bound`: a Bay copy asked to carry an IED that serves LNodes outside the Bay, or none of the
 *    Bay's (`OPTION_NOT_AVAILABLE { option: 'copiedIeds', value: <iedId> }`).
 */
export type LifecycleRefusalReason =
	| 'other-file'
	| 'other-ied'
	| 'other-device'
	| 'other-name'
	| 'target-holds-one-ied'
	| 'source-extension'
	| 'source-not-read'
	| 'instance-file-not-fork'
	| 'already-in-project'
	| 'source-not-updated'
	| 'no-instance'
	| 'no-lineage'
	| 'not-an-instance'
	| 'several-instances'
	| 'ied-frozen'
	| 'copy-root-only'
	| 'copy-not-offered'
	| 'ied-shared'
	| 'ied-not-bound'

/**
 * A lifecycle operation refused, as data: the error's key (`code`), why (`reason`), the error's `meta` without the
 * `reason` the thrown error adds to it, and its `detail`, naming the operation that refused.
 */
export type LifecycleRefusal = {
	code: LifecycleRefusalCode
	reason: LifecycleRefusalReason
	meta: Record<string, unknown>
	detail: string
}

/** The answer of a check that refuses. */
export type Refused = { refused: LifecycleRefusal }
