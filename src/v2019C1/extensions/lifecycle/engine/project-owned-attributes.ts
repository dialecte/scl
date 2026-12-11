import { EVERY_ATTRIBUTE } from './change-ownership.constants'
import {
	BOUND_INPUT_OWNED_ATTRIBUTES,
	CONF_REV_ONLY_RISES,
	BOUND_LNODE_KEEPING_ITS_TYPE,
	BOUND_LNODE_FOLLOWING_ITS_UUID,
	BOUND_LNODE_TYPE_KEPT_IN_A_FORK,
	BOUND_LNODE_OWNED_ATTRIBUTES,
	INSTANCE_CONFIGURATION_OWNED_ATTRIBUTES,
	IED_KEEPING_ITS_ORIGINAL_EDITION,
	IED_PROJECT_STATE_OWNED_ATTRIBUTES,
	LOGICAL_DEVICE_NAMED_BY_THE_PROJECT,
	ORIGINAL_EDITION_ATTRIBUTES,
	NO_PROJECT_OWNED_ATTRIBUTES,
	SPECIFIED_ON_IED_OWNED_ATTRIBUTES,
} from './project-owned-attributes.constants'

import { throwDialecteError } from '@dialecte/core'

import { SERVICE_TYPE_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { SPECIFIED_IED_NAME_ATTRIBUTE } from '@/v2019C1/constants/lnode-spec-naming'
import { isAssignedToIed } from '@/v2019C1/extensions/data-model/naming/lnode-naming'
import { CONF_REV_CONTROL_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { KeptAttributeReason } from './diff.types'
import type {
	ProjectOwnedAttributes,
	ProjectOwnedAttributesParams,
} from './project-owned-attributes.types'
import type { Scl } from '@/v2019C1/config'
import type { BoundLogicalNodeTypes } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The attributes of a project element a template neither compares into the decisions nor writes, whatever it holds,
 * each difference still listed as kept:
 * - an LNode bound to an IED keeps where it is implemented (its specification is its `LNodeSpecNaming`, compared as a
 *   child), a fork into a project included; a fork of the file itself takes the newer revision's binding
 *   (`bindingFollows`, `visibleAttributes`' re-targets); its type follows the template's, unless the consumer keeps it
 *   (`boundLogicalNodeTypes: 'keep'`): then a type change is listed as kept; the naming specifying it on an IED
 *   names the IED and logical device the commit writes (`SPECIFIED_ON_IED_OWNED_ATTRIBUTES`);
 * - a control block's configuration revision only rises: a template's lower than the project's is listed as kept;
 * - an IED's engineering right and owner are the project's state; the edition of the device file it came from stays
 *   when the template's IED states none (the first file's edition is the one recorded);
 * - the name of a logical device is the project's when the template's IED lets the system tool name them
 *   (`projectNamesLogicalDevices`), as its other names are (`namesFollow: 'project'`);
 * - an instance of a template keeps what it configures where it sits (`INSTANCE_CONFIGURATION_OWNED_ATTRIBUTES`: a
 *   behaviour description's file, a variable's value; `BOUND_INPUT_OWNED_ATTRIBUTES`: the source an input or output
 *   of an IED is bound to) — when its names are the project's (`namesFollow: 'project'`); a fork writes the newer
 *   revision's, as it does its names.
 *
 * Read from the project element's own attributes, so the report and the apply decide alike.
 */
export function projectOwnedAttributes(
	params: ProjectOwnedAttributesParams,
): ProjectOwnedAttributes {
	const owned = ownedByTheProject(params)
	const settings = systemSettingsOwned(params)
	const kept = params.notPermittedKept
	const handled = params.threeWayNames
	const merged = withSettingsAndEdits({ owned, settings, kept })
	if (!handled || handled.size === 0) return merged
	return {
		attributes: new Set([...merged.attributes, ...handled]),
		listedAsKept: new Map([...merged.listedAsKept].filter(([name]) => !handled.has(name))),
	}
}

function withSettingsAndEdits(params: {
	owned: ProjectOwnedAttributes
	settings: ProjectOwnedAttributes | undefined
	kept: ReadonlySet<string> | undefined
}): ProjectOwnedAttributes {
	const { owned, settings, kept } = params
	if (!settings && (!kept || kept.size === 0)) return owned
	return {
		attributes: new Set([...owned.attributes, ...(settings?.attributes ?? []), ...(kept ?? [])]),
		listedAsKept: new Map([
			...[...(kept ?? [])].map((name): [string, KeptAttributeReason] => [name, 'not-permitted']),
			...(settings?.listedAsKept ?? []),
			...owned.listedAsKept,
		]),
	}
}

/**
 * The attributes of a control block (or of the child holding a setting's attributes) the device file's Services let the
 * system tool configure: the project's, each difference listed as kept `system-setting`, unless the consumer takes the
 * newer version's over. None for any other element.
 */
function systemSettingsOwned(
	params: ProjectOwnedAttributesParams,
): ProjectOwnedAttributes | undefined {
	const { systemSettings, takenOver } = params
	if (!systemSettings || takenOver) return undefined
	const names = systemSettings.has(EVERY_ATTRIBUTE)
		? [...Object.keys(params.instanceAttributes), ...Object.keys(params.sourceAttributes ?? {})]
		: [...systemSettings]
	return {
		attributes: new Set(names),
		listedAsKept: new Map(names.map((name) => [name, 'system-setting'] as const)),
	}
}

function ownedByTheProject(params: ProjectOwnedAttributesParams): ProjectOwnedAttributes {
	const { tagName, instanceAttributes, namesFollow } = params
	if (
		CONF_REV_CONTROL_TAGS.has(tagName) &&
		isLowerRevision({
			template: params.sourceAttributes?.confRev,
			project: instanceAttributes.confRev,
		})
	)
		return CONF_REV_ONLY_RISES
	if (tagName === ('IED' satisfies Scl.ElementsOf))
		return statesOriginalEdition(params.sourceRecord)
			? IED_PROJECT_STATE_OWNED_ATTRIBUTES
			: IED_KEEPING_ITS_ORIGINAL_EDITION
	if (tagName === 'LNode') {
		if (!isAssignedToIed({ iedName: instanceAttributes.iedName }))
			return NO_PROJECT_OWNED_ATTRIBUTES
		const keepsType = keepsItsType(params.boundLogicalNodeTypes ?? 'follow')
		// a fork of the file itself: the binding is the file's own, the newer revision re-targets it (`readUpdateHolds`)
		if (params.bindingFollows)
			return keepsType ? BOUND_LNODE_TYPE_KEPT_IN_A_FORK : BOUND_LNODE_FOLLOWING_ITS_UUID
		return keepsType ? BOUND_LNODE_KEEPING_ITS_TYPE : BOUND_LNODE_OWNED_ATTRIBUTES
	}
	if (
		tagName === 'LNodeSpecNaming' &&
		isAssignedToIed({ iedName: instanceAttributes[SPECIFIED_IED_NAME_ATTRIBUTE] })
	)
		return SPECIFIED_ON_IED_OWNED_ATTRIBUTES
	if (!configuredWhereItSits(namesFollow)) return NO_PROJECT_OWNED_ATTRIBUTES
	if (tagName === ('LDevice' satisfies Scl.ElementsOf) && params.projectNamesLogicalDevices)
		return LOGICAL_DEVICE_NAMED_BY_THE_PROJECT
	const boundInput = BOUND_INPUT_OWNED_ATTRIBUTES.get(tagName)
	if (boundInput && isBound({ owned: boundInput, instanceAttributes })) return boundInput
	return INSTANCE_CONFIGURATION_OWNED_ATTRIBUTES.get(tagName) ?? NO_PROJECT_OWNED_ATTRIBUTES
}

/**
 * Whether a template's IED states the edition of its device file, any of the three attributes: they are followed or
 * kept together, never one by one, as together they name one edition (a release counts within its version and
 * revision): mixing the file's with the project's would record an edition no file was written in. None read when the
 * template is not at hand.
 */
function statesOriginalEdition(record: AnyTreeRecord | undefined): boolean {
	if (!record) return true
	return ORIGINAL_EDITION_ATTRIBUTES.some(function stated(name) {
		return readAttribute({ record, name, defaults: 'none' }) !== ''
	})
}

/**
 * Whether an input or output of the project names a source: any of its source attributes written. The service alone
 * names none: a template's input may say the service it expects.
 */
function isBound(params: {
	owned: ProjectOwnedAttributes
	instanceAttributes: Readonly<Record<string, string | undefined>>
}): boolean {
	return [...params.owned.attributes].some(
		(name) => name !== SERVICE_TYPE_ATTRIBUTE && Boolean(params.instanceAttributes[name]),
	)
}

/** Whether a template's configuration revision is below the project's (both unsigned counters). */
export function isLowerRevision(params: {
	template: string | undefined
	project: string | undefined
}): boolean {
	const { template, project } = params
	if (!template || !project || !/^\d+$/.test(template) || !/^\d+$/.test(project)) return false
	return Number(template) < Number(project)
}

/** Whether a bound LNode keeps the type it holds against a template: when the consumer says so. */
function keepsItsType(boundLogicalNodeTypes: BoundLogicalNodeTypes): boolean {
	switch (boundLogicalNodeTypes) {
		case 'keep':
			return true
		case 'follow':
			return false
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `projectOwnedAttributes: unhandled type rule ${String(boundLogicalNodeTypes satisfies never)}`,
			})
	}
}

/**
 * Whether a matched element is configured where it sits, as its names are: an instance of a template (`project`), not
 * a revision of the same file (`source`).
 */
function configuredWhereItSits(namesFollow: NamesFollow): boolean {
	switch (namesFollow) {
		case 'project':
			return true
		case 'source':
			return false
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `projectOwnedAttributes: unhandled names rule ${String(namesFollow satisfies never)}`,
			})
	}
}
