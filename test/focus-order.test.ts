import { Option } from 'effect';
import { focusCandidates, focusKey, numberRepeats, type FocusSnapshot } from '../src/focus-order';

const snapshot = (overrides: Partial<FocusSnapshot> = {}): FocusSnapshot => ({
	control: 'check',
	home: Option.none(),
	keyboard: true,
	row: Option.some('b'),
	rows: ['a', 'b', 'c'],
	...overrides,
});

describe('focusKey', () => {
	it('should tell a row control apart from a standalone control of the same name', () => {
		expect(focusKey('check', Option.some('a'))).toBe('["check","a"]');
		expect(focusKey('check', Option.none())).toBe('["check"]');
	});
});

describe('numberRepeats', () => {
	it('should number each description by how often it appeared before', () => {
		expect(numberRepeats(['a', 'b', 'a', 'a'])).toStrictEqual([
			'["a",0]',
			'["b",0]',
			'["a",1]',
			'["a",2]',
		]);
	});
});

describe('focusCandidates fallback rows', () => {
	/** The candidates after the focused row's own control and text. */
	const OWN_ROW = 2;
	const next = (rows: string[], focused: string, present: string[]): string[] =>
		focusCandidates(snapshot({ rows, row: Option.some(focused) }), new Set(present)).slice(OWN_ROW);

	it('should prefer the nearest later row that is still present', () => {
		expect(next(['a', 'b', 'c', 'd'], 'b', ['a', 'd'])).toStrictEqual([
			focusKey('check', Option.some('d')),
			focusKey('text', Option.some('d')),
		]);
	});

	it('should fall back to the nearest earlier row when no later row remains', () => {
		expect(next(['a', 'b', 'c', 'd'], 'd', ['a', 'b'])).toStrictEqual([
			focusKey('check', Option.some('b')),
			focusKey('text', Option.some('b')),
		]);
	});

	it('should never pick the focused row itself', () => {
		expect(next(['a', 'b'], 'b', ['b'])).toStrictEqual([]);
	});

	it('should find nothing when the list emptied or the row was not in it', () => {
		expect(next(['a', 'b'], 'a', [])).toStrictEqual([]);
		expect(next(['a', 'b'], 'z', ['a', 'b'])).toStrictEqual([]);
	});
});

describe('focusCandidates', () => {
	it('should only return to the exact control after pointer focus', () => {
		expect(focusCandidates(snapshot({ keyboard: false }), new Set(['c']))).toStrictEqual([
			focusKey('check', Option.some('b')),
		]);
	});

	it('should try the control, the row text, the next row, then the list home', () => {
		expect(
			focusCandidates(snapshot({ home: Option.some('fq-header') }), new Set(['a', 'c'])),
		).toStrictEqual([
			focusKey('check', Option.some('b')),
			focusKey('text', Option.some('b')),
			focusKey('check', Option.some('c')),
			focusKey('text', Option.some('c')),
			focusKey('fq-header', Option.none()),
		]);
	});

	it('should go straight to the home control when no row is left', () => {
		expect(focusCandidates(snapshot({ home: Option.some('add:Next') }), new Set())).toStrictEqual([
			focusKey('check', Option.some('b')),
			focusKey('text', Option.some('b')),
			focusKey('add:Next', Option.none()),
		]);
	});

	it('should only retry a standalone control and its home', () => {
		expect(
			focusCandidates(
				snapshot({
					control: 'daily:move',
					home: Option.some('daily:today'),
					row: Option.none(),
					rows: [],
				}),
				new Set(),
			),
		).toStrictEqual([
			focusKey('daily:move', Option.none()),
			focusKey('daily:today', Option.none()),
		]);
	});
});
