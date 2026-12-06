import type { DailyNote } from './daily-note';

/** How many of the tasks under a heading are done. */
type HeadingCount = { readonly done: number; readonly total: number };

const NONE = 0;
const STEP = 1;

type OpenHeading = { readonly level: number; readonly line: number };

/** The headings still open after a heading at `level`: those above it, then the heading itself. */
const openAfterHeading = (open: readonly OpenHeading[], heading: OpenHeading): OpenHeading[] => [
	...open.filter(({ level }) => level < heading.level),
	heading,
];

/** Adds one task, done or not, to every open heading's count. */
const countTask = (
	counts: Map<number, HeadingCount>,
	open: readonly OpenHeading[],
	checked: boolean,
): void => {
	for (const { line } of open) {
		const count = counts.get(line) ?? { done: NONE, total: NONE };
		counts.set(line, { done: count.done + Number(checked), total: count.total + STEP });
	}
};

/**
 * The done and total task counts under each heading, keyed by the heading's line. A heading owns
 * every task after it until the next heading of the same or a higher level, nested tasks included.
 */
const headingTaskCounts = (items: DailyNote['items']): Map<number, HeadingCount> => {
	const counts = new Map<number, HeadingCount>();
	let open: OpenHeading[] = [];
	for (const item of items) {
		if (item.type === 'heading') {
			open = openAfterHeading(open, { level: item.level, line: item.lineIndex });
			counts.set(item.lineIndex, { done: NONE, total: NONE });
		} else if (item.type === 'task') {
			countTask(counts, open, item.task.checked);
		}
	}
	return counts;
};

/** The count chip's text and its spoken form: "1/7", "1 of 7 done". */
const headingCountLabels = ({ done, total }: HeadingCount): { shown: string; spoken: string } => ({
	shown: `${done}/${total}`,
	spoken: `${done} of ${total} done`,
});

export { headingCountLabels, headingTaskCounts, type HeadingCount };
