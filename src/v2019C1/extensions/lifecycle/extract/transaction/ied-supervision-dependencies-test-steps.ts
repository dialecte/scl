import { EXPECTED_WARNINGS } from './ied-supervision-dependencies-test-steps.constants'

import { expect } from 'vitest'

import { SCL_NAMESPACES } from '@/v2019C1/config'
import { CONTROL_BLOCK_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/change-ownership.constants'
import { SUPERVISION_LN_CLASSES } from '@/v2019C1/extensions/lifecycle/layers/ied/select-ied-content.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { treeEntriesOf } from '@/v2019C1/test/tree-entries'

import type {
	ControlFollowsSourceParams,
	SupervisionDependencyTestCase,
	SupervisionExtractParams,
} from './ied-supervision-dependencies-test-steps.types'
import type { SclTest } from '@/v2019C1/test'
import type { TreeEntry } from '@/v2019C1/test/tree-entries.types'
import type { AnyAttribute, AnyTreeRecord } from '@dialecte/core'

/** The extraction of the selected IED from the source as imported, and what it must keep and leave out. */
export async function extractFromImportedSource(
	params: SclTest.ActParams<SupervisionDependencyTestCase>,
): Promise<SclTest.ActResult> {
	return extractAndExpect({ act: params, actualSource: params.source })
}

function scopedIdentity(entry: TreeEntry): string {
	const scope = entry.ancestors
		.filter(function nativeScope(record) {
			return (
				record.namespace.uri === SCL_NAMESPACES.default.uri &&
				['IED', 'AccessPoint', 'LDevice', 'LN0', 'LN'].includes(record.tagName)
			)
		})
		.map(function scopeSegment(record) {
			const names =
				record.tagName === 'LN' || record.tagName === 'LN0'
					? ['prefix', 'lnClass', 'inst']
					: [record.tagName === 'LDevice' ? 'inst' : 'name']
			return {
				tagName: record.tagName,
				identity: names.map(function value(name) {
					return readAttribute({ record, name })
				}),
			}
		})
	return JSON.stringify([
		...scope,
		{
			tagName: entry.record.tagName,
			name: readAttribute({ record: entry.record, name: 'name' }),
		},
	])
}

function retainedSelectedEntry(entry: TreeEntry): boolean {
	return (
		entry.record.namespace.uri === SCL_NAMESPACES.default.uri &&
		entry.ancestors.some(function selected(record) {
			return (
				record.namespace.uri === SCL_NAMESPACES.default.uri &&
				record.tagName === 'IED' &&
				readAttribute({ record, name: 'name' }) === 'Selected'
			)
		}) &&
		!entry.ancestors.some(function omitted(record) {
			return (
				record.namespace.uri === SCL_NAMESPACES.default.uri &&
				record.tagName === 'LN' &&
				SUPERVISION_LN_CLASSES.has(readAttribute({ record, name: 'lnClass' }))
			)
		})
	)
}

// Project public snapshot trees onto XML content, excluding only storage metadata and lexical ordering/prefixes.
function semanticSubtree(params: {
	tree: AnyTreeRecord
	attributeOverrides?: Record<string, string | undefined>
}): unknown {
	const { tree, attributeOverrides = {} } = params
	const attributes = tree.attributes
		.filter(function retained(attribute: AnyAttribute) {
			return !(
				!attribute.namespace?.uri &&
				Object.hasOwn(attributeOverrides, attribute.name) &&
				attributeOverrides[attribute.name] === undefined
			)
		})
		.map(function semanticAttribute(attribute: AnyAttribute) {
			return {
				name: attribute.name.split(':').at(-1),
				namespace: attribute.namespace?.uri ?? '',
				value:
					!attribute.namespace?.uri && Object.hasOwn(attributeOverrides, attribute.name)
						? attributeOverrides[attribute.name]
						: attribute.value,
			}
		})
		.sort(function attributeOrder(left, right) {
			return JSON.stringify([left.namespace, left.name]).localeCompare(
				JSON.stringify([right.namespace, right.name]),
			)
		})
	return {
		tagName: tree.tagName.split(':').at(-1),
		namespace: tree.namespace.uri,
		attributes,
		value: tree.value,
		tree: tree.tree.map(function semanticChild(child) {
			return semanticSubtree({ tree: child })
		}),
	}
}

export async function extractAndExpect(
	params: SupervisionExtractParams,
): Promise<SclTest.ActResult> {
	const { act, actualSource } = params
	const { target } = act
	if (!target) throw new Error('target required')
	const result = await target.transaction(async function extract(tx) {
		return tx.lifecycle.extract.ied({
			sourceQuery: actualSource.query,
			iedRef: { tagName: 'IED', id: 'selected-ied' },
			fileType: 'ISD',
			kind: 'instance',
			inputs: 'none',
			issuer: 'TEST_ISSUER',
			tool: 'TEST',
			who: 'test',
		})
	})
	expect(result.warnings).toHaveLength(EXPECTED_WARNINGS.length)
	expect(result.warnings).toEqual(expect.arrayContaining(EXPECTED_WARNINGS))

	await expectDataSetsFollowSource(params)
	await expectControlsFollowSource(params)
	await expectVendorHomonymsCopied(params)
	return { assertOn: 'target' }
}

/** Every dataset of the selected IED: gone when no ordinary FCDA is left, else the source one minus the supervision FCDAs. */
async function expectDataSetsFollowSource(params: SupervisionExtractParams): Promise<void> {
	const { act, actualSource } = params
	const { testCase } = act
	const target = act.target!
	const sourceTree = await actualSource.query.getSnapshot({ as: 'tree', unwrap: [] })
	const targetTree = await target.query.getSnapshot({ as: 'tree', unwrap: [] })
	const sourceEntries = treeEntriesOf(sourceTree).filter(retainedSelectedEntry)
	const targetEntries = treeEntriesOf(targetTree)
	const sourceDataSets = sourceEntries.filter(function dataSet(entry) {
		return entry.record.tagName === 'DataSet'
	})
	for (const sourceDataSet of sourceDataSets) {
		const identity = scopedIdentity(sourceDataSet)
		const counterparts = targetEntries.filter(function sameDataSet(entry) {
			return (
				entry.record.namespace.uri === SCL_NAMESPACES.default.uri &&
				entry.record.tagName === 'DataSet' &&
				scopedIdentity(entry) === identity
			)
		})
		const survivingChildren = sourceDataSet.record.tree.filter(function retained(child) {
			return !(
				child.namespace.uri === SCL_NAMESPACES.default.uri &&
				child.tagName === 'FCDA' &&
				SUPERVISION_LN_CLASSES.has(readAttribute({ record: child, name: 'lnClass' }))
			)
		})
		const survives = survivingChildren.some(function nativeFcda(child) {
			return child.namespace.uri === SCL_NAMESPACES.default.uri && child.tagName === 'FCDA'
		})
		expect(counterparts, identity).toHaveLength(survives ? 1 : 0)
		if (survives) {
			const expected = semanticSubtree({
				tree: { ...sourceDataSet.record, tree: survivingChildren },
			})
			const actual = semanticSubtree({ tree: counterparts[0].record })
			expect(actual, identity).toEqual(expected)
		}
	}
	const fcdas = await target.query.getRecordsByTagName('FCDA')
	const nativeFcdas = fcdas.filter(function native(record) {
		return record.namespace.uri === SCL_NAMESPACES.default.uri
	})
	for (const fcda of nativeFcdas) {
		expect(SUPERVISION_LN_CLASSES.has(readAttribute({ record: fcda, name: 'lnClass' }))).toBe(false)
	}
	expect(nativeFcdas).toHaveLength(testCase.nativeFcdas)
	const dataSets = await target.query.getRecordsByTagName('DataSet')
	const nativeDataSets = dataSets.filter(function native(record) {
		return record.namespace.uri === SCL_NAMESPACES.default.uri
	})
	expect(nativeDataSets).toHaveLength(testCase.nativeDataSets)
}

/** Every control block of the selected IED: the affected ones updated once, the others byte for byte. */
async function expectControlsFollowSource(params: SupervisionExtractParams): Promise<void> {
	const { act, actualSource } = params
	const { testCase } = act
	const target = act.target!
	const sourceTree = await actualSource.query.getSnapshot({ as: 'tree', unwrap: [] })
	const targetTree = await target.query.getSnapshot({ as: 'tree', unwrap: [] })
	const sourceEntries = treeEntriesOf(sourceTree).filter(retainedSelectedEntry)
	const targetEntries = treeEntriesOf(targetTree)
	for (const tag of CONTROL_BLOCK_TAGS) {
		const sourceControls = sourceEntries.filter(function sameTag(entry) {
			return entry.record.tagName === tag
		})
		const targetControls = targetEntries.filter(function nativeControl(entry) {
			return (
				entry.record.namespace.uri === SCL_NAMESPACES.default.uri && entry.record.tagName === tag
			)
		})
		expect(targetControls).toHaveLength(testCase.controlsPerTag)
		expect(targetControls.map(scopedIdentity).sort()).toEqual(
			sourceControls.map(scopedIdentity).sort(),
		)
		for (const targetControl of targetControls) {
			expectControlFollowsSource({ tag, targetControl, sourceControls, testCase })
		}
	}
}

/** One control block of the target against its source: updated once when affected, else unchanged. */
function expectControlFollowsSource(params: ControlFollowsSourceParams): void {
	const { tag, targetControl, sourceControls, testCase } = params
	const control = targetControl.record
	const identity = scopedIdentity(targetControl)
	const sourceCounterparts = sourceControls.filter(function sameIdentity(entry) {
		return scopedIdentity(entry) === identity
	})
	expect(sourceCounterparts, identity).toHaveLength(1)
	const sourceControl = sourceCounterparts[0]
	const association = readAttribute({ record: control, name: 'datSet' })
	const affected =
		readAttribute({ record: sourceControl.record, name: 'datSet' }) === 'Events' &&
		sourceControl.ancestors.some(function affectedDevice(record) {
			return (
				record.namespace.uri === SCL_NAMESPACES.default.uri &&
				record.tagName === 'LDevice' &&
				readAttribute({ record, name: 'inst' }) === 'LD1'
			)
		})
	if (affected) {
		const expected = semanticSubtree({
			tree: sourceControl.record,
			attributeOverrides: {
				datSet: testCase.expectedDatSet,
				...(tag === 'LogControl' ? { logEna: 'false' } : { confRev: testCase.expectedConfRev }),
			},
		})
		expect(semanticSubtree({ tree: control }), identity).toEqual(expected)
		const associationAttribute = readAttribute({
			record: control,
			name: 'datSet',
			fullObject: true,
		})
		expect(associationAttribute?.value).toBe(testCase.expectedDatSet)
		if (tag === 'LogControl') {
			expect(readAttribute({ record: control, name: 'logEna' })).toBe('false')
			expect(readAttributes({ record: control })).not.toHaveProperty('confRev')
		} else {
			expect(readAttribute({ record: control, name: 'confRev' })).toBe(testCase.expectedConfRev)
		}
	} else {
		expect(lexicalSubtree(control), identity).toEqual(lexicalSubtree(sourceControl.record))
	}
	if (association) {
		const parent = targetControl.ancestors.at(-1)
		if (!parent || !['LN0', 'LN'].includes(parent.tagName)) {
			throw new Error('native control must have a logical-node parent')
		}
		const matches = parent.tree.filter(function associatedDataSet(sibling) {
			return (
				sibling.namespace.uri === SCL_NAMESPACES.default.uri &&
				sibling.tagName === 'DataSet' &&
				readAttribute({ record: sibling, name: 'name' }) === association
			)
		})
		expect(matches).toHaveLength(1)
	}
}

/** Vendor content with the names of native elements travels as it is. */
async function expectVendorHomonymsCopied(params: SupervisionExtractParams): Promise<void> {
	const { act, actualSource } = params
	const target = act.target!
	const sourceTree = await actualSource.query.getSnapshot({ as: 'tree', unwrap: [] })
	const targetTree = await target.query.getSnapshot({ as: 'tree', unwrap: [] })
	const sourcePrivates = treeEntriesOf(sourceTree).filter(homonymsPrivate)
	const targetPrivates = treeEntriesOf(targetTree).filter(homonymsPrivate)
	for (const before of sourcePrivates) {
		expect(targetPrivates).toHaveLength(1)
		expect(lexicalSubtree(targetPrivates[0].record)).toEqual(lexicalSubtree(before.record))
	}
}

function homonymsPrivate(entry: TreeEntry): boolean {
	return (
		entry.record.tagName === 'Private' &&
		readAttribute({ record: entry.record, name: 'type' }) === 'vendor.homonyms'
	)
}

/**
 * A subtree as its XML writes it: tag and attribute names with their prefixes, the attributes in their order, the text
 * and the children, without the storage metadata. Two equal ones serialize to the same XML.
 */
function lexicalSubtree(tree: AnyTreeRecord): unknown {
	return {
		tagName: tree.tagName,
		namespace: tree.namespace.uri,
		attributes: tree.attributes.map(function lexicalAttribute(attribute: AnyAttribute) {
			return {
				name: attribute.name,
				namespace: attribute.namespace?.uri ?? '',
				value: attribute.value,
			}
		}),
		value: tree.value,
		tree: tree.tree.map(lexicalSubtree),
	}
}
