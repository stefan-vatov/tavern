/* eslint-disable eslint/no-magic-numbers */
import countLabel from '../src/plural';

describe('count labels', () => {
	it('uses the singular noun for exactly one', () => {
		expect(countLabel(1, 'task')).toBe('1 task');
		expect(countLabel(1, 'open task')).toBe('1 open task');
	});

	it('uses the plural noun for zero and for more than one', () => {
		expect(countLabel(0, 'task')).toBe('0 tasks');
		expect(countLabel(2, 'project')).toBe('2 projects');
		expect(countLabel(33, 'open task')).toBe('33 open tasks');
	});

	it('accepts an irregular plural', () => {
		expect(countLabel(1, 'child', 'children')).toBe('1 child');
		expect(countLabel(4, 'child', 'children')).toBe('4 children');
	});
});
