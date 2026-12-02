import asdNewerRevisionAllocationRoleBcuWithoutItsRef from './fixtures/fork/asd-newer-revision-allocation-role-bcu-without-its-ref.xml?raw'
import asdNewerRevisionAllocationRoleBcu from './fixtures/fork/asd-newer-revision-allocation-role-bcu.xml?raw'
import asdNewerRevisionDescRev2AllocationRoleBcu from './fixtures/fork/asd-newer-revision-desc-rev2-allocation-role-bcu.xml?raw'
import asdNewerRevisionDescRev2OnApplicationAndFunction from './fixtures/fork/asd-newer-revision-desc-rev2-on-application-and-function.xml?raw'
import asdNewerRevisionDescRev2SignalRoleLnodeLineage from './fixtures/fork/asd-newer-revision-desc-rev2-signal-role-lnode-lineage.xml?raw'
import asdNewerRevision from './fixtures/fork/asd-newer-revision.xml?raw'
import asdPreviousRevisionAllocationRoleBcu from './fixtures/fork/asd-previous-revision-allocation-role-bcu.xml?raw'
import asdPreviousRevisionAllocationRolesBcuAndGw from './fixtures/fork/asd-previous-revision-allocation-roles-bcu-and-gw.xml?raw'
import asdProjectAllocationRoleBcu from './fixtures/fork/asd-project-allocation-role-bcu.xml?raw'
import asdProjectAllocationRolesBcuAndGw from './fixtures/fork/asd-project-allocation-roles-bcu-and-gw.xml?raw'
import asdProjectSignalRoleLnodeLineage from './fixtures/fork/asd-project-signal-role-lnode-lineage.xml?raw'
import asdProject from './fixtures/fork/asd-project.xml?raw'
import { forkAct } from './fork-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ForkTestCase } from './fork-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

describe('asd fork: allocation roles and references across revisions', () => {
	const testCases: SclTest.TestCases<ForkTestCase> = {
		'a gained allocation role keeps its uuid': {
			sourceXml: asdNewerRevisionAllocationRoleBcu,
			targetXml: asdProject,
			applicationUuid: 'application-uuid',
			anchor: { id: 'project-bay' },
			expectedInstances: ['application-uuid', 'function-uuid'],
			expectedGroups: ['added AllocationRole', 'added AllocationRoleRef'],
			expectedQueries: [
				'//v2019C1:AllocationRole[@name="BCU"][@uuid="role-bcu-uuid"]',
				'//v2019C1:AllocationRoleRef[@allocationRoleUuid="role-bcu-uuid"]',
			],
			unexpectedQueries: ['//v2019C1:AllocationRole[@templateUuid]'],
		},
		'an allocation role the previous revision held and the newer one dropped is removed': {
			sourceXml: asdNewerRevision,
			targetXml: asdProjectAllocationRoleBcu,
			baseXml: asdPreviousRevisionAllocationRoleBcu,
			applicationUuid: 'application-uuid',
			anchor: { id: 'project-bay' },
			expectedInstances: ['application-uuid', 'function-uuid'],
			expectedGroups: ['removed AllocationRole', 'removed AllocationRoleRef'],
			expectedQueries: ['//v2019C1:Application[@uuid="application-uuid"]'],
			unexpectedQueries: ['//v2019C1:AllocationRole', '//v2019C1:AllocationRoleRef'],
		},
		"without the previous revision, an allocation role the newer one lacks is the project's own and kept":
			{
				sourceXml: asdNewerRevision,
				targetXml: asdProjectAllocationRoleBcu,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['removed AllocationRoleRef', 'target-only AllocationRole'],
				expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
			},
		'an allocation role the previous revision held and the newer one dropped goes with the change of the application':
			{
				sourceXml: asdNewerRevisionDescRev2OnApplicationAndFunction,
				targetXml: asdProjectAllocationRoleBcu,
				baseXml: asdPreviousRevisionAllocationRoleBcu,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Application'],
				expectedCompanions: ['removed AllocationRole', 'removed AllocationRoleRef'],
				unexpectedQueries: ['//v2019C1:AllocationRole', '//v2019C1:AllocationRoleRef'],
			},
		"without the previous revision, an allocation role the newer one lacks stays a decision of its own beside the application's change":
			{
				sourceXml: asdNewerRevisionDescRev2OnApplicationAndFunction,
				targetXml: asdProjectAllocationRoleBcu,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Application', 'target-only AllocationRole'],
				expectedCompanions: ['removed AllocationRoleRef'],
				expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
			},
		'an allocation role the newer revision still holds is no companion of the change of the application':
			{
				sourceXml: asdNewerRevisionDescRev2AllocationRoleBcu,
				targetXml: asdProjectAllocationRoleBcu,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Application'],
				expectedCompanions: [],
				expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
			},
		'an allocation role the application no longer refers to, that the newer revision still holds, is kept':
			{
				sourceXml: asdNewerRevisionAllocationRoleBcuWithoutItsRef,
				targetXml: asdProjectAllocationRoleBcu,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['removed AllocationRoleRef'],
				expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
				unexpectedQueries: ['//v2019C1:AllocationRoleRef'],
			},
		'of two allocation roles, the one the newer revision dropped is removed and the other kept': {
			sourceXml: asdNewerRevisionAllocationRoleBcu,
			targetXml: asdProjectAllocationRolesBcuAndGw,
			baseXml: asdPreviousRevisionAllocationRolesBcuAndGw,
			applicationUuid: 'application-uuid',
			anchor: { id: 'project-bay' },
			expectedInstances: ['application-uuid', 'function-uuid'],
			expectedGroups: ['removed AllocationRole', 'removed AllocationRoleRef'],
			expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
			unexpectedQueries: ['//v2019C1:AllocationRole[@uuid="role-gw-uuid"]'],
		},
		'references that point at what they pointed at in the previous revision are matched, not removed and added again':
			{
				sourceXml: asdNewerRevisionDescRev2SignalRoleLnodeLineage,
				targetXml: asdProjectSignalRoleLnodeLineage,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Application'],
				expectedCompanions: [],
				expectedQueries: [
					'//v2019C1:SignalRole[@uuid="signal-uuid"]/v2019C1:LNodeDataRef[@lnodeUuid="lnode-uuid"]',
				],
				unexpectedQueries: ['(//v2019C1:LNodeDataRef)[2]'],
			},
	}

	runSclTestCases.withExport({ testCases, act: forkAct })
})
