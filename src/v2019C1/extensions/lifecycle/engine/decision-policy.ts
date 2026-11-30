import { DECISION_POLICY_RULES, DEFAULT_DECISION_POLICY } from './decision-policy.constants'

import { invariant } from '@dialecte/core/utils'

import { SCL_ERRORS } from '@/v2019C1/errors'

import type { DecisionPolicy, DecisionPolicyRule } from './decision-policy.types'
import type { DecisionGroup, DecisionMap, DiffReport } from './diff.types'

/**
 * The report under a decision policy: each group marked as the policy says, the policy recorded, and the track the
 * full one when the policy says its groups need a decision.
 */
export function withDecisionPolicy(params: {
	report: DiffReport
	decisionPolicy: DecisionPolicy | undefined
}): DiffReport {
	const { report } = params
	const decisionPolicy = params.decisionPolicy ?? DEFAULT_DECISION_POLICY
	const rule = decisionPolicyRule({ decisionPolicy })
	const { markGroup } = rule
	const instances = markGroup
		? report.instances.map(function markInstance(instance) {
				return { ...instance, groups: instance.groups.map((group) => markGroup({ group })) }
			})
		: report.instances
	const groups = instances.flatMap((instance) => instance.groups)
	const needsDecisions = report.needsDecisions || (rule.needsDecisions?.({ groups }) ?? false)
	return { ...report, instances, decisionPolicy, needsDecisions }
}

/** Refuse, before any write, decisions the report's decision policy does not take (none recorded: the default). */
export function assertDecisionPolicyKept(params: {
	report: DiffReport
	groups: readonly DecisionGroup[]
	decisions: DecisionMap
}): void {
	const { report, groups, decisions } = params
	const decisionPolicy = report.decisionPolicy ?? DEFAULT_DECISION_POLICY
	decisionPolicyRule({ decisionPolicy }).assertDecisions?.({ groups, decisions })
}

/**
 * The row of a decision policy. A value the table does not hold (a report read back from a file, a caller without
 * types) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'decisionPolicy', value }`).
 */
function decisionPolicyRule(params: { decisionPolicy: string }): DecisionPolicyRule {
	const { decisionPolicy } = params
	invariant(isDecisionPolicy(decisionPolicy), {
		key: SCL_ERRORS.OPTION_NOT_AVAILABLE,
		meta: { option: 'decisionPolicy', value: decisionPolicy },
		detail: `the decision policy "${decisionPolicy}" is none of ${Object.keys(DECISION_POLICY_RULES).join(', ')}`,
	})
	return DECISION_POLICY_RULES[decisionPolicy]
}

/** Whether a value is a policy the table holds. */
function isDecisionPolicy(value: string): value is DecisionPolicy {
	return Object.hasOwn(DECISION_POLICY_RULES, value)
}
