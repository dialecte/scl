/** A text of the report the update writes (`written`) or keeps (`kept`), with what it says of the edit. */
export type TextItem = {
	list: 'written' | 'kept'
	before: string
	after: string
	base?: string
	notPermitted?: true
	undecided?: true
	reason?: string
	takenOver?: true
}

/** An attribute of the report the update writes (`written`) or keeps (`kept`), with what it says of the edit. */
export type AttributeItem = {
	tagName: string
	list: 'written' | 'kept'
	name: string
	before?: string
	after?: string
	base?: string
	notPermitted?: true
	undecided?: true
	reason?: string
	takenOver?: true
}
