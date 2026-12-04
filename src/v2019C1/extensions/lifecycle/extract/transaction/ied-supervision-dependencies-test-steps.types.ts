import type { CONTROL_TAGS } from './ied-supervision-dependencies-test-steps.constants'
import type { SclTest } from '@/v2019C1/test'
import type { TreeEntry } from '@/v2019C1/test/tree-entries.types'

export type SupervisionDependencyTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The `datSet` of the affected consumers: absent when their dataset lost its last FCDA and went. */
	expectedDatSet: 'Events' | undefined
	nativeFcdas: number
	nativeDataSets: number
	controlsPerTag: number
	expectedConfRev: string
}
export type SupervisionExtractParams = {
	act: SclTest.ActParams<SupervisionDependencyTestCase>
	actualSource: SclTest.ActParams<SupervisionDependencyTestCase>['source']
}
export type ControlFollowsSourceParams = {
	tag: (typeof CONTROL_TAGS)[number]
	targetControl: TreeEntry
	sourceControls: TreeEntry[]
	testCase: SupervisionDependencyTestCase
}
