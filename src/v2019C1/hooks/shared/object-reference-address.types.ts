/**
 * The names an object reference value gives an element: from its IED's name and its logical device's `inst`
 * (`P1LD0/...`), from its logical device's `ldName` when it has one (`BAY1_CTRL/...`), and from inside its IED (`@LD0/...`).
 */
export type ElementAddress = { byIed: string; byLdName?: string; relative: string }
