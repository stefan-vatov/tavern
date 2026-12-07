/* eslint-disable eslint/no-magic-numbers */
import { rowLeave } from '../src/completion-motion';

describe('row leave', () => {
	it('collapses a completed row from its height while fading, over 180ms', () => {
		const leave = rowLeave(39, false);
		expect(leave.keyframes[0]).toEqual({ height: '39px', minHeight: '39px', opacity: 1 });
		expect(leave.keyframes[1]).toMatchObject({ borderTopWidth: '0px', height: '0px', opacity: 0 });
		expect(leave.options).toMatchObject({ duration: 180, fill: 'forwards' });
	});

	it('only fades under reduced motion, over 120ms', () => {
		const leave = rowLeave(39, true);
		expect(leave.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
		expect(leave.options).toMatchObject({ duration: 120, fill: 'forwards' });
	});
});
