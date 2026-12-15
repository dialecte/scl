import type { createSclTestProject } from '@/v2019C1/test/hydrated-test'

/** A project opened for a test, with its document. */
export type Opened = Awaited<ReturnType<typeof createSclTestProject>>
