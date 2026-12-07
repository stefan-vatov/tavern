/* eslint-disable no-magic-numbers */
import { describe, expect, it } from 'vitest';
import { swapGlides } from '../src/reorder-motion';

describe('swapGlides', () => {
	it('glides both swapped rows from their old tops when the moved row could not stay put', () => {
		const before = new Map([
			['a', 100],
			['b', 139],
			['c', 178],
		]);
		const after = new Map([
			['a', 139],
			['b', 100],
			['c', 178],
		]);
		expect(swapGlides('b', before, after)).toEqual([
			{ key: 'a', offset: -39 },
			{ key: 'b', offset: 39 },
		]);
	});

	it('glides nothing when scrolling kept the moved row in place', () => {
		const before = new Map([
			['a', 100],
			['b', 139],
		]);
		const after = new Map([
			['a', 178],
			['b', 139],
		]);
		expect(swapGlides('b', before, after)).toEqual([]);
	});

	it('ignores sub-pixel rounding and rows that were not on screen before', () => {
		const before = new Map([
			['a', 100],
			['b', 139.4],
		]);
		const after = new Map([
			['a', 139],
			['b', 139],
			['new', 60],
		]);
		expect(swapGlides('b', before, after)).toEqual([]);
		expect(swapGlides('a', before, after)).toEqual([{ key: 'a', offset: -39 }]);
	});

	it('glides nothing for a moved row missing after the rebuild', () => {
		expect(swapGlides('b', new Map([['b', 100]]), new Map())).toEqual([]);
	});
});
