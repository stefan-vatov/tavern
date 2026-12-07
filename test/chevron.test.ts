import { chevronTurn } from '../src/chevron';

describe('chevron turn', () => {
	it('turns down when a section expands and back to the right when it collapses', () => {
		expect(chevronTurn(true)).toEqual(['-90deg', '0deg']);
		expect(chevronTurn(false)).toEqual(['0deg', '-90deg']);
	});
});
