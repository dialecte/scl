import asdNewerRevisionDescRev2OnApplicationAndFunction from './fixtures/fork/asd-newer-revision-desc-rev2-on-application-and-function.xml?raw'
import asdNewerRevisionDescRev2OnApplication from './fixtures/fork/asd-newer-revision-desc-rev2-on-application.xml?raw'
import asdNewerRevisionGainedFunction from './fixtures/fork/asd-newer-revision-gained-function.xml?raw'
import asdNewerRevision from './fixtures/fork/asd-newer-revision.xml?raw'
import asdProjectDescRev1 from './fixtures/fork/asd-project-desc-rev1.xml?raw'
import asdProjectEmptyBay from './fixtures/fork/asd-project-empty-bay.xml?raw'
import asdProjectWithASecondEmptyBay from './fixtures/fork/asd-project-with-a-second-empty-bay.xml?raw'
import asdProject from './fixtures/fork/asd-project.xml?raw'
import { forkAct } from './fork-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ForkTestCase } from './fork-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

describe('asd fork: the newer revision of the same file, its uuids kept: where it lands', () => {
	const testCases: SclTest.TestCases<ForkTestCase> = {
		'the application and its composed function are reconciled in place, their uuids kept': {
			sourceXml: asdNewerRevisionDescRev2OnApplicationAndFunction,
			targetXml: asdProjectDescRev1,
			applicationUuid: 'application-uuid',
			anchor: { id: 'project-bay' },
			expectedInstances: ['application-uuid', 'function-uuid'],
			expectedGroups: ['modified Application', 'modified Function'],
			expectedQueries: [
				'//v2019C1:Application[@uuid="application-uuid"][@desc="rev2"]',
				'//default:Function[@uuid="function-uuid"][@desc="rev2"]',
			],
			unexpectedQueries: [
				'//v2019C1:Application[@templateUuid]',
				'//default:Function[@templateUuid]',
				'//*[@desc="rev1"]',
			],
		},
		'a composed function the newer revision gained keeps its uuid and the reference names it; a second fork adds nothing':
			{
				sourceXml: asdNewerRevisionGainedFunction,
				targetXml: asdProject,
				nextForks: [{}],
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid', undefined],
				expectedGroups: ['added Function', 'added FunctionRef'],
				expectedQueries: [
					'//default:Function[@name="Ctrl"][@uuid="gained-function-uuid"]/default:LNode[@uuid="gained-lnode-uuid"]',
					'//v2019C1:FunctionRef[@functionUuid="gained-function-uuid"]',
				],
				unexpectedQueries: [
					'//default:Function[@templateUuid]',
					'//v2019C1:FunctionSclRef',
					'//default:Function[@name="Ctrl"][2]',
					'//default:Function[starts-with(@name, "Ctrl_")]',
				],
			},
		'a first fork of the application into a bay places it with every uuid of the file, no lineage, no provenance':
			{
				sourceXml: asdNewerRevision,
				targetXml: asdProjectEmptyBay,
				nextForks: [{}],
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: [undefined, undefined],
				expectedGroups: ['added Application', 'added Function'],
				expectedQueries: [
					'//default:Bay[@name="B1"]//v2019C1:Application[@uuid="application-uuid"]/v2019C1:FunctionRole[@uuid="role-uuid"]',
					'//default:Bay[@name="B1"]/default:Function[@uuid="function-uuid"]/default:LNode[@uuid="lnode-uuid"]',
				],
				unexpectedQueries: [
					'//*[@templateUuid]',
					'//v2019C1:ApplicationSclRef',
					'//v2019C1:FunctionSclRef',
					'//v2019C1:Application[2]',
					'//default:Function[2]',
				],
			},
		'scoped to a bay that lacks it, an application the project holds in another bay is reconciled where it sits, not placed beside it':
			{
				sourceXml: asdNewerRevisionDescRev2OnApplication,
				targetXml: asdProjectWithASecondEmptyBay,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-empty-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Application'],
				expectedQueries: [
					'//default:Bay[@uuid="bay-uuid"]//v2019C1:Application[@uuid="application-uuid"][@desc="rev2"]',
				],
				unexpectedQueries: ['//default:Bay[@name="Empty"]/*', '(//v2019C1:Application)[2]'],
				targetInstance: 'project-empty-bay',
			},
		'a template update leaves the application a fork placed: a new instance is placed beside it': {
			sourceXml: asdNewerRevision,
			targetXml: asdProjectWithASecondEmptyBay,
			applicationUuid: 'application-uuid',
			anchor: { id: 'project-empty-bay' },
			expectedInstances: [undefined, undefined],
			expectedGroups: ['added Application', 'added Function'],
			expectedQueries: [
				'//default:Bay[@uuid="bay-uuid"]//v2019C1:Application[@uuid="application-uuid"][not(@templateUuid)]',
				'//default:Bay[@name="Empty"]//v2019C1:Application[@templateUuid="application-uuid"]',
			],
			scenario: 'template',
		},
	}

	runSclTestCases.withExport({ testCases, act: forkAct })
})
