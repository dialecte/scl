import asdNewerRevisionFunctionRenamedProt2 from './fixtures/fork/asd-newer-revision-function-renamed-prot2.xml?raw'
import asdProjectEmptyBay from './fixtures/fork/asd-project-empty-bay.xml?raw'
import asdProject from './fixtures/fork/asd-project.xml?raw'
import { forkAct } from './fork-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { readRevisionTwin } from '@/v2019C1/test/revision-twins'

import type { ForkTestCase } from './fork-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

describe('asd fork: real application files and renames', () => {
	const testCases: SclTest.TestCases<ForkTestCase> = {
		'a real application file forked into an empty bay, then its next revision: the file uuids, its own lineage only, nothing added':
			{
				sourceXml: readRevisionTwin({ twin: 'applicationRenamesFunctions', revision: 1 }),
				targetXml: asdProjectEmptyBay,
				nextForks: [
					{ sourceXml: readRevisionTwin({ twin: 'applicationRenamesFunctions', revision: 2 }) },
				],
				applicationUuid: '00000000-0000-4000-8000-000000000110',
				anchor: { id: 'project-bay' },
				expectedInstances: [undefined, undefined],
				expectedGroups: ['added Application', 'added Function'],
				expectedQueries: [
					'//v2019C1:Application[@uuid="00000000-0000-4000-8000-000000000110"]',
					'//default:Function[@name="Breaker_Fn"][@uuid="00000000-0000-4000-8000-000000000120"]',
					'//default:SubFunction[@uuid="00000000-0000-4000-8000-000000000122"][@templateUuid="00000000-0000-4000-8000-000000000126"]',
					'//v2019C1:AllocationRole[@uuid="00000000-0000-4000-8000-000000000114"]',
					'//v2019C1:FunctionCategory[@uuid="00000000-0000-4000-8000-000000000104"][@templateUuid="00000000-0000-4000-8000-000000000105"]',
					'(//*[@templateUuid])[9]',
					'(//v2019C1:FunctionSclRef)[4]',
				],
				unexpectedQueries: [
					'(//*[@templateUuid])[10]',
					'(//v2019C1:FunctionSclRef)[5]',
					'//v2019C1:ApplicationSclRef',
					'//v2019C1:Application[2]',
					'//default:Function[2]',
					'//v2019C1:AllocationRole[2]',
					'//v2019C1:FunctionCategory[2]',
				],
			},
		'a real application file that gains a role and a behaviour: those two listed, nothing else': {
			sourceXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 2 }),
			targetXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 1 }),
			applicationUuid: '00000000-0000-4000-8000-000000000210',
			anchor: { uuid: '00000000-0000-4000-8000-000000000203' },
			expectedInstances: [
				'00000000-0000-4000-8000-000000000210',
				'00000000-0000-4000-8000-000000000220',
			],
			expectedGroups: ['added BehaviorDescription', 'added FunctionRole'],
			expectedQueries: [
				'//v2019C1:FunctionRole[@uuid="00000000-0000-4000-8000-000000000215"]',
				'//v2019C1:BehaviorDescription[@uuid="00000000-0000-4000-8000-000000000216"]',
			],
			unexpectedQueries: ['(//v2019C1:LNodeDataRef)[3]', '(//v2019C1:FunctionRole)[4]'],
		},
		'a real application file forked to its next revision and back, each given the other as base: as it was':
			{
				sourceXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 2 }),
				targetXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 1 }),
				baseXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 1 }),
				nextForks: [
					{
						sourceXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 1 }),
						baseXml: readRevisionTwin({ twin: 'applicationGainsElements', revision: 2 }),
					},
				],
				applicationUuid: '00000000-0000-4000-8000-000000000210',
				anchor: { uuid: '00000000-0000-4000-8000-000000000203' },
				expectedInstances: [
					'00000000-0000-4000-8000-000000000210',
					'00000000-0000-4000-8000-000000000220',
				],
				expectedGroups: ['added BehaviorDescription', 'added FunctionRole'],
				unexpectedQueries: [
					'//v2019C1:FunctionRole[@uuid="00000000-0000-4000-8000-000000000215"]',
					'//v2019C1:BehaviorDescription',
				],
				expectedAsBefore: [
					'00000000-0000-4000-8000-000000000210',
					'00000000-0000-4000-8000-000000000220',
				],
			},
		'a composed function the newer revision renamed takes its new name, and the references to it follow':
			{
				sourceXml: asdNewerRevisionFunctionRenamedProt2,
				targetXml: asdProject,
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['modified Function'],
				expectedQueries: [
					'//default:Function[@uuid="function-uuid"][@name="Prot2"]',
					'//v2019C1:FunctionRef[@functionUuid="function-uuid"][@function="TEMPLATE/TEMPLATE/TEMPLATE/Prot2"]',
				],
				unexpectedQueries: ['//*[@function="TEMPLATE/TEMPLATE/TEMPLATE/Prot"]'],
			},
		'a real application file that renames three subfunctions: the renames listed and applied, every path follows':
			{
				sourceXml: readRevisionTwin({ twin: 'applicationRenamesFunctions', revision: 2 }),
				targetXml: readRevisionTwin({ twin: 'applicationRenamesFunctions', revision: 1 }),
				baseXml: readRevisionTwin({ twin: 'applicationRenamesFunctions', revision: 1 }),
				applicationUuid: '00000000-0000-4000-8000-000000000110',
				anchor: { uuid: '00000000-0000-4000-8000-000000000103' },
				expectedInstances: [
					'00000000-0000-4000-8000-000000000110',
					'00000000-0000-4000-8000-000000000120',
				],
				expectedGroups: [
					'modified Application',
					'modified SubFunction',
					'modified SubFunction',
					'modified SubFunction',
				],
				expectedQueries: [
					'//v2019C1:Application[@uuid="00000000-0000-4000-8000-000000000110"][@type="Interface"]',
					'//default:SubFunction[@uuid="00000000-0000-4000-8000-000000000122"][@name="Trip conditioner"]',
					'//default:SubFunction[@uuid="00000000-0000-4000-8000-000000000123"][@name="Trip output"]',
					'//default:SubFunction[@uuid="00000000-0000-4000-8000-000000000124"][@name="Application management"]',
					'//v2019C1:SourceRef[@uuid="00000000-0000-4000-8000-000000000141"][contains(@source, "Trip conditioner")]',
					'//v2019C1:FunctionCatRef[contains(@function, "Trip conditioner")]',
				],
				unexpectedQueries: [
					'//*[contains(@source, "Output conditioner") or contains(@function, "Output conditioner") or contains(@sourceRef, "Output conditioner")]',
					'//*[contains(@function, "Digital output")]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: forkAct })
})
