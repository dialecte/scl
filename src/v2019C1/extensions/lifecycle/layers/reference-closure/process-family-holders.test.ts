import { GROUNDED_NODE_REFERRERS } from '../topology/grounded-terminals.constants'
import { PROCESS_REFERENCE_FAMILIES } from './reference-closure.constants'

import { describe, expect, it } from 'vitest'

// A family is one pair of the registry, and its holders are every element the registry says names that target: the
// terminal-node family is the Terminal and the NeutralPoint, both naming a node by the same uuid attribute.
describe('the holders of the process families', () => {
	it.each([
		{ family: 'source-signal' as const, holders: ['SourceRef'] },
		{ family: 'control-signal' as const, holders: ['ControlRef'] },
		{ family: 'function-reference' as const, holders: ['FunctionCatRef', 'FunctionRef'] },
		{ family: 'terminal-node' as const, holders: ['NeutralPoint', 'Terminal'] },
	])('$family → its holders read from the registry', ({ family, holders }) => {
		expect([...PROCESS_REFERENCE_FAMILIES[family].holders].sort()).toEqual(holders)
	})

	it('the elements that may name the grounded node → the holders of the terminal-node family', () => {
		expect([...GROUNDED_NODE_REFERRERS].sort()).toEqual(
			[...PROCESS_REFERENCE_FAMILIES['terminal-node'].holders].sort(),
		)
	})
})
