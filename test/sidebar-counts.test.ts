/* eslint-disable eslint/no-magic-numbers */
import { inboxCardCount, queueCardCounts } from '../src/sidebar-counts';

describe('sidebar card counts', () => {
	it('should mark only the zero counts on the global queue card', () => {
		expect(queueCardCounts(0, 33)).toEqual([
			{ text: '0 queued', zero: true },
			{ text: '33 open', zero: false },
		]);
		expect(queueCardCounts(2, 0)).toEqual([
			{ text: '2 queued', zero: false },
			{ text: '0 open', zero: true },
		]);
	});

	it('should ask to sort a non-empty inbox and call an empty one empty', () => {
		expect(inboxCardCount(7)).toEqual({ text: '7 to sort', zero: false });
		expect(inboxCardCount(1)).toEqual({ text: '1 to sort', zero: false });
		expect(inboxCardCount(0)).toEqual({ text: 'Empty', zero: true });
	});
});
