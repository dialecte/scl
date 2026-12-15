/** Where the consumer lands a connection: on a subnetwork the project holds (by its name) or one the placement adds. */
export type LandingChoice = { create: { name: string } } | { existing: { name: string } }
