import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: controlBlocksAndTheirAddresses }

// control-blocks-and-their-addresses.xml: P1 holds LD0 (GSEControl gcb1 and gcb3, SampledValueControl gcb3 and svc1) and
// LD1 (GSEControl gcb1) on AP1; the import binds the addresses of the file to their control blocks by cbUuid. No address
// names gcb3. A GSE or SMV naming its control block by ldInst and cbName alone (no cbUuid) arises when a first
// transaction creates it for a control block that was there before: the commit does not bind it. It follows the rename
// of its control block (cbName) and of its logical device (ldInst), and the commit then binds it.
describe('a GSE or SMV naming its control block by names alone follows its rename', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'F1: a names-only GSE of LD0 gcb3, the GSEControl gcb3 renamed gcb9 -> the GSE takes gcb9 and the commit binds its cbUuid':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcb9"][@cbUuid="p1-ld0-gcb3-uuid"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb3"]'],
			},
		'F2: a names-only SMV of LD0 gcb3, the SampledValueControl gcb3 renamed svc9 -> the SMV takes svc9 and the commit binds its cbUuid':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'SMV',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'SampledValueControl', id: 'p1-ld0-smv-gcb3' },
							{ attributes: { name: 'svc9' } },
						)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:SMV[@ldInst="LD0"][@cbName="svc9"][@cbUuid="p1-ld0-smv-gcb3-uuid"]',
				],
				unexpectedQueries: ['//default:SMV[@cbName="gcb3"]'],
			},
		'F3: a names-only GSE of LD0 gcb3 under the three ConnectedAPs of P1, gcb3 renamed gcb9 -> each takes gcb9, one update each':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						for (const connectedAp of [
							'p1-ap1-connected',
							'p1-ap2-connected',
							'p1-ap3-connected',
						]) {
							await addNamesOnlyAddress({
								tx,
								connectedAp,
								tagName: 'GSE',
								ldInst: 'LD0',
								cbName: 'gcb3',
							})
						}
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				stagedUpdates: { GSE: 3 },
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:GSE[@cbName="gcb9"][@cbUuid="p1-ld0-gcb3-uuid"]',
					'//default:ConnectedAP[@iedName="P1"][@apName="AP2"]/default:GSE[@cbName="gcb9"][@cbUuid="p1-ld0-gcb3-uuid"]',
					'//default:ConnectedAP[@iedName="P1"][@apName="AP3"]/default:GSE[@cbName="gcb9"][@cbUuid="p1-ld0-gcb3-uuid"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb3"]'],
			},
		'F4: a names-only GSE of LD0 gcb3 created and gcb3 renamed gcb9 in one transaction -> the GSE takes gcb9 and stays without cbUuid':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcb9"][not(@cbUuid)]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb3"]'],
			},
		'F5: a names-only GSE of LD0 gcb3, the LDevice LD0 renamed LD7 -> the GSE takes LD7 and the commit binds its cbUuid':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD7' } })
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:GSE[@ldInst="LD7"][@cbName="gcb3"][@cbUuid="p1-ld0-gcb3-uuid"]',
				],
				unexpectedQueries: ['//default:GSE[@ldInst="LD0"]'],
			},
		'F6: a names-only GSE and SMV of LD0 gcb3, the GSEControl gcb3 renamed gcb9 -> the GSE takes gcb9, the SMV stays on gcb3':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'SMV',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: [
					'//default:GSE[@ldInst="LD0"][@cbName="gcb9"]',
					'//default:SMV[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb3"]', '//default:SMV[@cbName="gcb9"]'],
			},
		'F10: a names-only GSE of LD0 gcb3 of P1, another IED named P1 as well, gcb3 renamed gcb9 -> the GSE stays on gcb3 and is listed in notFollowed':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P2' } })
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
		'F11: a names-only GSE of LD0 gcb3, the GSEControl gcb3 renamed svc1 (an SMV of LD0 svc1 exists) -> the GSE takes svc1 beside the SMV':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'svc1' } },
						)
					},
				],
				expectedQueries: [
					'//default:GSE[@ldInst="LD0"][@cbName="svc1"][@cbUuid="p1-ld0-gcb3-uuid"]',
					'//default:SMV[@ldInst="LD0"][@cbName="svc1"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb3"]'],
			},
		// gcb1 of LD0 takes the name gcb3 and gives it back: while gcb3 is renamed, two control blocks of the LN0 hold it
		'F13: a names-only GSE of LD0 gcb3, another GSEControl of the LN0 holding gcb3, gcb3 renamed gcb9 -> the GSE stays on gcb3 and is listed in notFollowed':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb3' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb1' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
		// LD1 takes the inst LD0 first: while LD0 is renamed, two logical devices of P1 hold it
		'F14: a names-only GSE of LD0 gcb3, another LDevice of P1 holding LD0, LD0 renamed LD7 -> the GSE stays on LD0 and is listed in notFollowed':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD0' } })
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD7' } })
					},
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-another'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
