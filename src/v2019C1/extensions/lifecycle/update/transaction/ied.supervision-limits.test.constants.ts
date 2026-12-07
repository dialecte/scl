const LD0 = '//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]'

export const LGOS1_PROJECT = `${LD0}/default:LN[@lnClass="LGOS"][@inst="1"]`

export const LGOS2_PROJECT = `${LD0}/default:LN[@lnClass="LGOS"][@inst="2"]`

/** The project's own LGOS2 (uuid …0a), whatever number it holds after the update. */
export const OWN_LGOS = `${LD0}/default:LN[@lnClass="LGOS"][@uuid="b1000000-0000-4000-8000-00000000000a"]`

export const OWN_LGOS_AS_3 = `${LD0}/default:LN[@lnClass="LGOS"][@inst="3"][@uuid="b1000000-0000-4000-8000-00000000000a"]`

export const OWN_LSVS = `${LD0}/default:LN[@lnClass="LSVS"][@uuid="b1000000-0000-4000-8000-00000000000b"]`

export const LGOS_COUNT_2 = `${LD0}[count(default:LN[@lnClass="LGOS"])=2]`

export const LGOS_COUNT_3 = `${LD0}[count(default:LN[@lnClass="LGOS"])=3]`

export const LGOS_COUNT_TWO_IN_IED =
	'//default:IED[@name="BAY1_P1"][count(.//default:LN[@lnClass="LGOS"])=2]'

export const LGOS3_FILE = `${LD0}/default:LN[@lnClass="LGOS"][@inst="3"]`
