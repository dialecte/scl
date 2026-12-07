/** Style definition for a category of nodes in a diagram. */
export interface CategoryStyle {
	fill: string
	stroke: string
	color: string
	edgeColor: string
	label: string
}

/** Configuration for a single mermaid diagram. */
export interface DiagramConfig {
	title: string
	categories: Record<string, CategoryStyle>
	/** Assign each element to a category. Unlisted elements are excluded. */
	elementCategory: Record<string, string>
	/** Elements excluded from edges (too many parents). Noted textually. */
	sharedChildren?: string[]
	note?: string
	/** Dashed reference edges (source -> target). */
	referenceEdges?: Record<string, string>
}
