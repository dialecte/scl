import { Scl } from '@/v2019C1/config'

export type StripConfig = {
	/** 'root': remove attributes from root element only (shallow).
	 *  'tree': remove attributes recursively from root and all descendants. */
	scope: 'root' | 'tree'
	attributes: string[]
}

export type RetagRootConfig = {
	/** Replace the root tagName when it matches `from`. */
	from: Scl.ElementsOf
	to: Scl.ElementsOf
}

/**
 * Per source record id, the attributes its clone is written with over the source's: the names a copy takes where it
 * lands, written with the clone, so no rename of it is ever staged.
 */
export type WrittenAttributes = ReadonlyMap<string, Readonly<Record<string, string>>>
