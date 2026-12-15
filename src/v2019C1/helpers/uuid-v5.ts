import {
	SHA1_INITIAL_STATE,
	SHA1_ROUND_CONSTANTS,
	UUID_V5_VERSION,
	TEXT_ENCODER,
	UUID_VARIANT_10,
} from './uuid-v5.constants'

/** The SHA-1 digest of a text's UTF-8 bytes, as 40 lowercase hex digits. Synchronous. */
export function sha1OfText(text: string): string {
	return hexOf({ bytes: sha1OfBytes({ bytes: TEXT_ENCODER.encode(text) }) })
}

/** The name-based (version 5) uuid of `name` in `namespace`, lowercase 8-4-4-4-12. Synchronous. */
export function uuidV5(params: { namespace: string; name: string }): string {
	const namespaceBytes = bytesOfUuid({ uuid: params.namespace })
	const nameBytes = TEXT_ENCODER.encode(params.name)
	const named = new Uint8Array(namespaceBytes.length + nameBytes.length)
	named.set(namespaceBytes)
	named.set(nameBytes, namespaceBytes.length)
	const digest = sha1OfBytes({ bytes: named }).slice(0, 16)
	digest[6] = (digest[6] & 0x0f) | UUID_V5_VERSION
	digest[8] = (digest[8] & 0x3f) | UUID_VARIANT_10
	const hex = hexOf({ bytes: digest })
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The SHA-1 digest of some bytes: the message padded to whole 64-byte blocks, each block folded into the state. */
function sha1OfBytes(params: { bytes: Uint8Array }): Uint8Array {
	const { bytes } = params
	const blockCount = Math.ceil((bytes.length + 9) / 64)
	const padded = new Uint8Array(blockCount * 64)
	padded.set(bytes)
	padded[bytes.length] = 0x80
	const view = new DataView(padded.buffer)
	const bitLength = bytes.length * 8
	view.setUint32(padded.length - 8, Math.floor(bitLength / 0x1_0000_0000))
	view.setUint32(padded.length - 4, bitLength >>> 0)

	const hasher = createBlockHasher({ view })
	for (let at = 0; at < padded.length; at += 64) hasher.fold({ at })
	return hasher.digest()
}

/**
 * The SHA-1 working buffers over one padded message: `fold` folds the 64-byte block at `at` into the state, written
 * in place (one message, many blocks: no allocation per block).
 */
function createBlockHasher(params: { view: DataView }): {
	fold(params: { at: number }): void
	digest(): Uint8Array
} {
	const { view } = params
	const state = Int32Array.from(SHA1_INITIAL_STATE)
	const schedule = new Int32Array(80)

	function fold(foldParams: { at: number }): void {
		const { at } = foldParams
		for (let round = 0; round < 16; round++) schedule[round] = view.getInt32(at + round * 4)
		for (let round = 16; round < 80; round++) {
			const mixed =
				schedule[round - 3] ^ schedule[round - 8] ^ schedule[round - 14] ^ schedule[round - 16]
			schedule[round] = (mixed << 1) | (mixed >>> 31)
		}
		let first = state[0]
		let second = state[1]
		let third = state[2]
		let fourth = state[3]
		let fifth = state[4]
		for (let round = 0; round < 80; round++) {
			const group = Math.floor(round / 20)
			const mixed =
				group === 0
					? (second & third) | (~second & fourth)
					: group === 2
						? (second & third) | (second & fourth) | (third & fourth)
						: second ^ third ^ fourth
			const next =
				(((first << 5) | (first >>> 27)) +
					mixed +
					fifth +
					SHA1_ROUND_CONSTANTS[group] +
					schedule[round]) |
				0
			fifth = fourth
			fourth = third
			third = (second << 30) | (second >>> 2)
			second = first
			first = next
		}
		state[0] = (state[0] + first) | 0
		state[1] = (state[1] + second) | 0
		state[2] = (state[2] + third) | 0
		state[3] = (state[3] + fourth) | 0
		state[4] = (state[4] + fifth) | 0
	}

	function digest(): Uint8Array {
		const bytes = new Uint8Array(20)
		const digestView = new DataView(bytes.buffer)
		for (let word = 0; word < 5; word++) digestView.setInt32(word * 4, state[word])
		return bytes
	}

	return { fold, digest }
}

/** The 16 bytes of a uuid written 8-4-4-4-12, in either case. */
function bytesOfUuid(params: { uuid: string }): Uint8Array {
	const hex = params.uuid.replaceAll('-', '')
	const bytes = new Uint8Array(16)
	for (let at = 0; at < 16; at++) bytes[at] = Number.parseInt(hex.slice(at * 2, at * 2 + 2), 16)
	return bytes
}

/** Bytes as lowercase hex. */
function hexOf(params: { bytes: Uint8Array }): string {
	let hex = ''
	for (const byte of params.bytes) hex += byte.toString(16).padStart(2, '0')
	return hex
}
