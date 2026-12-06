/* eslint-disable eslint/no-magic-numbers */
import { parseDailyNote } from '../src/daily-note';
import { headingCountLabels, headingTaskCounts } from '../src/daily-heading-counts';

const counts = (markdown: string) => {
	const note = parseDailyNote(markdown);
	const byLine = headingTaskCounts(note.items);
	return Object.fromEntries(
		note.items
			.filter((item) => item.type === 'heading')
			.map((item) => [item.text, byLine.get(item.lineIndex)]),
	);
};

describe('daily heading counts', () => {
	it('counts done and total tasks under each heading, nested tasks included', () => {
		expect(
			counts(
				'## General\n### Plan\n- [x] One\n- [ ] Two\n  - [x] Child\n### Meetings\n- [ ] Call\n',
			),
		).toStrictEqual({
			General: { done: 2, total: 4 },
			Plan: { done: 2, total: 3 },
			Meetings: { done: 0, total: 1 },
		});
	});

	it('ends a heading at the next heading of the same or a higher level', () => {
		expect(
			counts('### Plan\n- [ ] A\n## Later\n- [x] B\n### Deep\n#### Deeper\n- [x] C\n'),
		).toStrictEqual({
			Plan: { done: 0, total: 1 },
			Later: { done: 2, total: 2 },
			Deep: { done: 1, total: 1 },
			Deeper: { done: 1, total: 1 },
		});
	});

	it('counts nothing under an empty heading and ignores tasks before the first heading', () => {
		expect(counts('- [x] Loose\n### Plan\nSome prose.\n')).toStrictEqual({
			Plan: { done: 0, total: 0 },
		});
	});

	it('shows the count as done over total and speaks it in words', () => {
		expect(headingCountLabels({ done: 1, total: 7 })).toStrictEqual({
			shown: '1/7',
			spoken: '1 of 7 done',
		});
	});
});
