import { fsd as updateFsd } from './fsd'
import { writesToInstance } from './writes-to-instance'

import { toRef } from '@dialecte/core/helpers'
import { invariant } from '@dialecte/core/utils'

import { SCL_ERRORS } from '@/v2019C1/errors'
import {
	findComposedFunctionsInScope,
	scopeOfInstance,
} from '@/v2019C1/extensions/lifecycle/instance'
import {
	NO_VARIANT_SELECTION,
	resolveComposedFunctions,
	sharedSelection,
} from '@/v2019C1/extensions/lifecycle/layers/application'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type {
	CascadeComposedFunctionsParams,
	ComposedFunctionsCascade,
} from './cascade-composed-functions.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { AppliedFunction } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { VariantSelection } from '@/v2019C1/extensions/lifecycle/layers/application'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * Function-layer cascade of an application update: every function the template composes is
 * reconciled where the project holds it, and placed where it does not.
 *
 * Several instances of the application may exist, each with its own functions, each in its own
 * bay. A function is therefore handled per instance:
 *  - the functions an instance refers to are its own: each is reconciled where it sits;
 *  - a function the template gained is new to every instance: each instance the update writes to
 *    gets its own, on the level that instance lives on — in the bay of its other functions, not
 *    under the element the update was started from. A function of that lineage already there that
 *    belongs to no instance is taken instead of a new one; with several, the consumer chose;
 *  - a function that belongs to no instance is reconciled when it sits where the consumer started.
 *
 * What stands for each function, per instance, is {@link resolveComposedFunctions}: the answer the
 * report announced. The references an instance gained to such a function are repointed by the
 * caller, from the redirect mappings returned for that instance.
 */
export async function cascadeComposedFunctions(
	tx: Core.Transaction<Config>,
	params: CascadeComposedFunctionsParams,
): Promise<ComposedFunctionsCascade> {
	const { sourceQuery, applicationRef, targetParent, applicationInstances } = params
	const readOnlyInstances = params.readOnlyInstances ?? []

	const cascade: ComposedFunctionsCascade = {
		functions: [],
		redirectMappings: new Map(),
		standsOn: new Map(),
	}
	// what stands for each composed function, per instance: the answer the report announced
	const composedFunctions = await resolveComposedFunctions(tx, {
		sourceQuery,
		applicationRef,
		applicationInstances: [
			...applicationInstances.map(({ instance }) => instance),
			...readOnlyInstances,
		],
		anchor: targetParent,
		matchKey: scenarioPolicy({ scenario: params.scenario }).matchKey,
		decisionMappings: params.decisionMappings,
	})

	for (const { child, standings, unclaimed } of composedFunctions) {
		const functionRef = child.ref as Scl.Ref<'Function'>
		const sourceUuid = child.lineage
		// the functions of the project to reconcile
		const reconcilables = new Map<string, AnyTrackedRecord>()
		// the selections of the instances of the application standing on each function of the project
		const standers = new Map<string, VariantSelection[]>()
		for (const { instance, accepted } of applicationInstances) {
			// the instance's own groups write to it: what it gains, takes or chooses waits for that
			const written = writesToInstance({ accepted })
			const standing = standings.get(instance.id)
			if (!standing) continue
			const selection = params.selections?.get(instance.id) ?? NO_VARIANT_SELECTION
			if (standing.kind === 'owned') {
				for (const owned of standing.elements) {
					reconcilables.set(owned.id, owned)
					standers.set(owned.id, [...(standers.get(owned.id) ?? []), selection])
					standOn({ standsOn: cascade.standsOn, instance, functionId: owned.id })
				}
				continue
			}
			// a function the instance takes is one it stands on, written or not, as the report reads it: reconciled
			// where it sits, decided by its own groups whatever the instance's own — the reference to it may be declined
			if (standing.kind === 'taken') {
				const taken = standing.element
				reconcilables.set(taken.id, taken)
				standers.set(taken.id, [...(standers.get(taken.id) ?? []), selection])
				standOn({ standsOn: cascade.standsOn, instance, functionId: taken.id })
				// the reference the instance gains to it is repointed only when the instance is written
				if (sourceUuid && written)
					redirectFor({
						cascade,
						instance,
						sourceUuid,
						target: toRef(taken) as Scl.Ref<Scl.ElementsOf>,
					})
				continue
			}
			if (!sourceUuid) continue
			// a function placed for the instance is decided by its own groups, whatever the instance's own: the reference
			// to it may be declined; choosing one waits for a write to the instance
			if (!written && standing.kind !== 'placed') continue
			// several qualify where the instance lives: nothing is written until the consumer chose
			invariant(standing.kind !== 'undecided', {
				key: SCL_ERRORS.MAPPING_UNDECIDED,
				meta: { sourceId: functionRef.id, tagName: functionRef.tagName, kind: 'shared' },
				detail: `which <Function> "${functionRef.id}" the application instance "${instance.id}" stands on is not decided: several functions of that lineage qualify, choose one or have a new one placed`,
			})
			// a function the template gained that the instance's selection leaves out is not placed for it
			if (selection.leftOut.has(functionRef.id)) continue
			const [placed] = await updateFsd(tx, {
				sourceQuery,
				functionRef,
				targetParent: standing.level,
				// a fresh one, whatever another instance holds
				scenario: params.scenario,
				matchesByName: params.matchesByName,
				placesFresh: true,
				removalBase: params.removalBase,
				placeholderLineages: params.placeholderLineages,
				// placed as part of the application template: its provenance is the application's
				partOfTemplate: true,
				// listed by the report once per instance of the application
				placedFor: toRef(instance) as Scl.Ref<Scl.ElementsOf>,
				report: params.report,
				decisions: params.decisions,
				keepNameTypesFrom: params.keepNameTypesFrom,
				redirectMappings: params.redirectMappings,
				decisionMappings: params.decisionMappings,
			})
			if (!placed?.ref.id) continue
			cascade.functions.push(placed)
			standOn({ standsOn: cascade.standsOn, instance, functionId: placed.ref.id })
			redirectFor({ cascade, instance, sourceUuid, target: placed.ref })
		}
		// an application outside the scope is read, never written: what it owns and takes is reconciled where it lies in the
		// scope, by its own selection. Under an application target the others only claim their functions.
		for (const instance of params.scope?.kind === 'within' ? readOnlyInstances : []) {
			const standing = standings.get(instance.id)
			const selection = params.selections?.get(instance.id) ?? NO_VARIANT_SELECTION
			if (standing?.kind === 'owned')
				for (const owned of standing.elements) {
					reconcilables.set(owned.id, owned)
					standers.set(owned.id, [...(standers.get(owned.id) ?? []), selection])
				}
			if (standing?.kind === 'taken') {
				reconcilables.set(standing.element.id, standing.element)
				standers.set(standing.element.id, [...(standers.get(standing.element.id) ?? []), selection])
			}
		}
		for (const unowned of unclaimed) reconcilables.set(unowned.id, unowned)

		const scoped = await findComposedFunctionsInScope(tx, {
			scope: params.scope ?? { kind: 'whole' },
			scopeCache: params.scopeCache ?? new Map(),
			records: [...reconcilables.values()],
		})
		for (const functionInstance of scoped) {
			const reconciled = await reconcileWhereItSits(tx, {
				params,
				functionRef,
				functionInstance,
				// a function several instances compose leaves out only what none of them uses
				selection: sharedSelection(standers.get(functionInstance.id) ?? []),
			})
			cascade.functions.push(...reconciled)
		}
	}

	return cascade
}

/** Reconcile one function of the project against its source function, under the element it sits in. */
async function reconcileWhereItSits(
	tx: Core.Transaction<Config>,
	context: {
		params: CascadeComposedFunctionsParams
		functionRef: Scl.Ref<'Function'>
		functionInstance: AnyTrackedRecord
		selection: VariantSelection
	},
): Promise<AppliedFunction[]> {
	const { params, functionRef, functionInstance, selection } = context

	const parent = functionInstance.parent
	if (!parent) return []

	return updateFsd(tx, {
		sourceQuery: params.sourceQuery,
		functionRef,
		targetParent: { tagName: parent.tagName, id: parent.id } as Scl.Ref<Scl.ElementsOf>,
		scenario: params.scenario,
		matchesByName: params.matchesByName,
		removalBase: params.removalBase,
		placeholderLineages: params.placeholderLineages,
		// part of the application template: the file it records is the application's
		partOfTemplate: true,
		report: params.report,
		decisions: params.decisions,
		keepNameTypesFrom: params.keepNameTypesFrom,
		scope: scopeOfInstance({ record: functionInstance }),
		redirectMappings: params.redirectMappings,
		decisionMappings: params.decisionMappings,
		selection,
	})
}

/** Record that an instance of the application stands on a function of the project. */
function standOn(params: {
	standsOn: Map<string, Set<string>>
	instance: AnyTrackedRecord
	functionId: string
}): void {
	const { standsOn, instance, functionId } = params
	const functions = standsOn.get(instance.id) ?? new Set<string>()
	functions.add(functionId)
	standsOn.set(instance.id, functions)
}

/** The function that stands, for an instance of the application, for a function the template gained. */
function redirectFor(params: {
	cascade: ComposedFunctionsCascade
	instance: AnyTrackedRecord
	sourceUuid: string
	target: Scl.Ref<Scl.ElementsOf>
}): void {
	const { cascade, instance, sourceUuid, target } = params
	const instanceRedirects = cascade.redirectMappings.get(instance.id) ?? []
	instanceRedirects.push({ sourceUuid, target })
	cascade.redirectMappings.set(instance.id, instanceRedirects)
}
