import { collectSclOutputViolations } from './assert-scl-output'
import { SCL_OUTPUT_CHECK } from './assert-scl-output.constants'
import { ALL_XMLNS_NAMESPACES, runSclTestCases } from './hydrated-test'
import { isSclXsdConfigured } from './scl-xsd'

import { createTestProject } from '@dialecte/core/test'
import { describe, expect } from 'vitest'

import { SCL_NAMESPACES } from '@/v2019C1/config'
import { SCL_DIALECTE } from '@/v2019C1/declaration.constants'

import type { SclOutputCheck } from './assert-scl-output.types'
import type { SclTest } from './hydrated-test.types'

const FUNCTION_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e01'
const LNODE_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e02'
const OTHER_LNODE_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e03'
const THIRD_LNODE_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e06'
const BEHAVIOUR_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e04'
const ROLE_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e05'
const MISSING_UUID = '0f9a2c55-7c39-4f4e-9d6a-2a7b8c1d0e99'

describe('collectSclOutputViolations', () => {
	type TestCase = SclTest.BaseTestCase & {
		sourceXml: string
		/** Read the document as a hand-made test document. */
		asTestDocument?: boolean
		/** The checks reporting, in order, one entry per violation. */
		expectedChecks: SclOutputCheck[]
		/** The exact lines of the checks other than the validator (whose wording is its own). */
		expectedDescriptions: string[]
	}

	const testCases: Record<string, TestCase> = {
		'a valid file → nothing': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: [],
			expectedDescriptions: [],
		},
		'two inputs of one behaviour description with one variable name → uniqueness, and the validator':
			{
				sourceXml: /* xml */ `
					<SCL ${ALL_XMLNS_NAMESPACES}>
						<Header id="output-check"/>
						<Substation name="S1">
							<VoltageLevel name="V1">
								<Bay name="B1">
									<Function name="F1" uuid="${FUNCTION_UUID}">
										<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
										<Private type="eIEC61850-6-100">
											<eIEC61850-6-100:BehaviorDescription name="BD1" uuid="${BEHAVIOUR_UUID}">
												<eIEC61850-6-100:InputVar varName="in1" dataName="CSWI1" lnodeUuid="${LNODE_UUID}"/>
												<eIEC61850-6-100:InputVar varName="in1" dataName="CSWI1" lnodeUuid="${LNODE_UUID}"/>
											</eIEC61850-6-100:BehaviorDescription>
										</Private>
									</Function>
								</Bay>
							</VoltageLevel>
						</Substation>
					</SCL>
				`,
				expectedChecks: ['xsd', 'uniqueness'],
				expectedDescriptions: [
					'[uniqueness] <InputVar> varName="in1" repeats an earlier sibling under SCL/Substation[S1]/VoltageLevel[V1]/Bay[B1]/Function[F1]/BehaviorDescription[BD1] (uniqueChildNameInBehaviorDescription)',
				],
			},
		'two logical nodes of one function with one identity → uniqueness, and the validator': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" prefix="P" lnClass="XCBR" lnInst="1" uuid="${OTHER_LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" prefix="P" lnClass="XCBR" lnInst="1" uuid="${THIRD_LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: ['xsd', 'uniqueness'],
			expectedDescriptions: [
				'[uniqueness] <LNode> lnInst="1" lnClass="XCBR" iedName="None" ldInst="LD1" prefix="P" repeats an earlier sibling under SCL/Substation[S1]/VoltageLevel[V1]/Bay[B1]/Function[F1] (uniqueLNodeInFunctionB)',
			],
		},
		'two logical nodes with one identity whose prefix is left out (its default) → the validator only':
			{
				sourceXml: /* xml */ `
					<SCL ${ALL_XMLNS_NAMESPACES}>
						<Header id="output-check"/>
						<Substation name="S1">
							<VoltageLevel name="V1">
								<Bay name="B1">
									<Function name="F1" uuid="${FUNCTION_UUID}">
										<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
										<LNode iedName="None" ldInst="LD1" lnClass="CSWI" lnInst="1" uuid="${OTHER_LNODE_UUID}"/>
									</Function>
								</Bay>
							</VoltageLevel>
						</Substation>
					</SCL>
				`,
				expectedChecks: ['xsd'],
				expectedDescriptions: [],
			},
		'a function reference naming no function → references': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<Private type="eIEC61850-6-100">
							<eIEC61850-6-100:AllocationRole name="Operator" uuid="${ROLE_UUID}">
								<eIEC61850-6-100:FunctionRef functionUuid="${MISSING_UUID}"/>
							</eIEC61850-6-100:AllocationRole>
						</Private>
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: ['references'],
			expectedDescriptions: [
				`[references] [dangling] <FunctionRef> functionUuid="${MISSING_UUID}" points at no element of the document`,
			],
		},
		'two elements with one uuid → identity, and the validator': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="2" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: ['xsd', 'identity'],
			expectedDescriptions: [
				`[identity] duplicate-instance-uuid: uuid "${LNODE_UUID}" is used by 2 elements (LNode); every instance UUID in an SCL shall be unique.`,
			],
		},
		'a logical node in the 6-100 namespace under a bay → schema': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<eIEC61850-6-100:LNode iedName="None" lnClass="XCBR" lnInst="1"/>
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: ['schema'],
			expectedDescriptions: [
				`[schema] [namespace] <eIEC61850-6-100:LNode> under <Bay>: is in ${SCL_NAMESPACES.v2019C1.uri}, schema declares ${SCL_NAMESPACES.default.uri}`,
			],
		},
		'a logical node class the schema refuses → the validator only': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="DomainLN" lnInst="1" uuid="${OTHER_LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			// the class on the logical node (with the validator's note that it holds no value) and on the
			// specification naming the import writes for it
			expectedChecks: ['xsd', 'xsd', 'xsd'],
			expectedDescriptions: [],
		},
		'a file without a Header → the validator stops at the missing Header': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" lnClass="DomainLN" lnInst="1" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expectedChecks: ['xsd'],
			expectedDescriptions: [],
		},
		'the same file read as a test document → given a Header, the validator reads its content': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" lnClass="DomainLN" lnInst="1" uuid="${LNODE_UUID}"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			asTestDocument: true,
			// the class on the logical node and on the specification naming the import writes for it
			expectedChecks: ['xsd', 'xsd'],
			expectedDescriptions: [],
		},
		'a readable test uuid → refused by the validator': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" lnClass="XCBR" lnInst="1" uuid="breaker-lnode-uuid"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			// the pattern, and the validator's note that the uuid key could not read the value
			expectedChecks: ['xsd', 'xsd'],
			expectedDescriptions: [],
		},
		'the same uuid read in a test document → read as a uuid': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" lnClass="XCBR" lnInst="1" uuid="breaker-lnode-uuid"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			asTestDocument: true,
			expectedChecks: [],
			expectedDescriptions: [],
		},
		'a name written as a uuid in a test document → still refused': {
			sourceXml: /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Header id="output-check"/>
					<Substation name="S1">
						<VoltageLevel name="V1">
							<Bay name="B1">
								<Function name="F1" uuid="${FUNCTION_UUID}">
									<LNode iedName="None" ldInst="LD1" prefix="" lnClass="CSWI" lnInst="1" uuid="${LNODE_UUID}"/>
									<LNode iedName="None" ldInst="LD1" lnClass="XCBR" lnInst="1" uuid="Breaker"/>
								</Function>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			asTestDocument: true,
			expectedChecks: ['xsd'],
			expectedDescriptions: [],
		},
	}

	async function act(testCase: TestCase) {
		const { project, source } = await createTestProject({
			dialecte: SCL_DIALECTE,
			sourceXml: testCase.sourceXml,
		})
		try {
			const { checks, violations } = await collectSclOutputViolations({
				project,
				document: source.document,
				asTestDocument: testCase.asTestDocument,
			})
			// without the schema files the validator does not run, and the report says so
			const xsdRan = isSclXsdConfigured()
			expect(checks).toEqual(
				Object.values(SCL_OUTPUT_CHECK).filter(function ranCheck(check) {
					return xsdRan || check !== SCL_OUTPUT_CHECK.xsd
				}),
			)
			expect(
				violations.map(function checkOf(violation) {
					return violation.check
				}),
			).toEqual(
				testCase.expectedChecks.filter(function ranCheck(check) {
					return xsdRan || check !== SCL_OUTPUT_CHECK.xsd
				}),
			)
			expect(
				violations
					.filter(function notTheValidator(violation) {
						return violation.check !== SCL_OUTPUT_CHECK.xsd
					})
					.map(function descriptionOf(violation) {
						return violation.description
					}),
			).toEqual(testCase.expectedDescriptions)
		} finally {
			await project.destroy()
		}
	}

	runSclTestCases.generic(testCases, act)
})
