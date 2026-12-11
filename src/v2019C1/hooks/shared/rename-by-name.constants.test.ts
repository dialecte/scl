import { BY_NAME_REFERRERS, NAMING_SCOPES } from './rename-by-name.constants'

import { describe, expect, it } from 'vitest'

// The naming scopes and the referrers of each naming kind are read from the definition and the reference pairs, not
// listed: the keys of the definition give the scopes, the registry the referrers, in its order.
describe('the by-name rename data is derived from the definition and the registry', () => {
	it('the key constraints of the definition give five naming scopes', () => {
		expect(Object.fromEntries(NAMING_SCOPES)).toEqual({
			IED: { holder: 'SCL', selector: ['IED'] },
			AccessPoint: { holder: 'IED', selector: ['AccessPoint'] },
			LDevice: { holder: 'IED', selector: ['AccessPoint', 'Server', 'LDevice'] },
			GSEControl: { holder: 'LN0', selector: ['GSEControl'] },
			SampledValueControl: { holder: 'LN0', selector: ['SampledValueControl'] },
		})
	})

	it('the access point is named by seven referrers in registry order, each carried by its attribute', () => {
		const referrers = BY_NAME_REFERRERS.get('accessPoint') ?? []
		expect(
			referrers.map((referrer) => [referrer.tagName, referrer.carrier, referrer.relative]),
		).toEqual([
			['Association', { attribute: 'apRef' }, false],
			['ClientLN', { attribute: 'apRef' }, false],
			['ConnectedAP', { attribute: 'apName' }, false],
			['ExtCtrl', { attribute: 'apRef' }, true],
			['IEDName', { attribute: 'apRef' }, false],
			['KDC', { attribute: 'apName' }, false],
			['ServerAt', { attribute: 'apName' }, false],
		])
	})
})
