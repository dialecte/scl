/** The SHA-1 initial hash value, five 32-bit words. */
export const SHA1_INITIAL_STATE = [
	0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0,
] as const

/** The SHA-1 round constants, one per group of 20 rounds. */
export const SHA1_ROUND_CONSTANTS = [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6] as const

/** The version nibble (5, name-based with SHA-1) and the variant bits (10) of a version-5 uuid. */
export const UUID_V5_VERSION = 0x50
export const UUID_VARIANT_10 = 0x80

/** One UTF-8 encoder for every name and text hashed. */
export const TEXT_ENCODER = new TextEncoder()
