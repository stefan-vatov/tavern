/* eslint-disable no-magic-numbers */
import { describe, expect, it } from 'vitest';
import { renameTops, swapGlides } from '../src/reorder-motion';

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

describe('renameTops', () => {
	const keyOf = (id: string): string => `row:${id}`;

	it('follows rows whose positional ids a swap changed, so the swap can still glide', () => {
		const before = new Map([
			['row:next:2:reboot', 100],
			['row:next:3:snapshot', 139],
			['row:other', 178],
		]);
		const renamed = new Map([
			['next:2:reboot', 'next:3:reboot'],
			['next:3:snapshot', 'next:2:snapshot'],
			['block:kept', 'block:kept'],
		]);
		const tops = renameTops(before, renamed, keyOf);
		expect(tops).toEqual(
			new Map([
				['row:next:3:reboot', 100],
				['row:next:2:snapshot', 139],
				['row:other', 178],
			]),
		);
		const after = new Map([
			['row:next:2:snapshot', 100],
			['row:next:3:reboot', 139],
			['row:other', 178],
		]);
		expect(swapGlides('row:next:2:snapshot', tops, after)).toEqual([
			{ key: 'row:next:2:snapshot', offset: 39 },
			{ key: 'row:next:3:reboot', offset: -39 },
		]);
	});

	it('leaves out rows the write removed', () => {
		expect(renameTops(new Map([['row:gone', 100]]), new Map([['gone', '']]), keyOf)).toEqual(
			new Map(),
		);
	});
});
