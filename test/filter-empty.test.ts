import { Option } from 'effect';
import { activeFilter, filterNoMatchLabel } from '../src/filter-empty';

describe('filter empty states', () => {
	it('quotes the words that matched nothing', () => {
		expect(filterNoMatchLabel('zzz')).toBe('No tasks match “zzz”.');
		expect(filterNoMatchLabel('  two words ')).toBe('No tasks match “two words”.');
	});

	it('treats a blank filter as no filter', () => {
		expect(activeFilter('')).toStrictEqual(Option.none());
		expect(activeFilter('   ')).toStrictEqual(Option.none());
		expect(activeFilter(' fu ')).toStrictEqual(Option.some('fu'));
	});
});
