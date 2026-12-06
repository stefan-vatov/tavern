import { Option } from 'effect';

/** A row's task text, which takes focus when the row lacks the control that had it. */
const TEXT_CONTROL = 'text';
const MISSING = -1;
const START = 0;
const STEP = 1;

/** The focused control before a rebuild, described by what it acts on rather than where it sits. */
type FocusSnapshot = {
	control: string;
	home: Option.Option<string>;
	keyboard: boolean;
	row: Option.Option<string>;
	/** The identities of the rows in the focused row's list, in document order. */
	rows: readonly string[];
};

const focusKey = (control: string, row: Option.Option<string>): string =>
	JSON.stringify([control, ...Option.toArray(row)]);

/** Numbers repeated descriptions in order, so two rows that read the same stay distinct. */
const numberRepeats = (descriptions: readonly string[]): string[] => {
	const seen = new Map<string, number>();
	return descriptions.map((description) => {
		const count = seen.get(description) ?? START;
		seen.set(description, count + STEP);
		return JSON.stringify([description, count]);
	});
};

/**
 * The row that inherits focus when the focused row is gone: the nearest later row of its list
 * that is still present, otherwise the nearest earlier one.
 */
const fallbackRow = (
	rows: readonly string[],
	focused: string,
	present: ReadonlySet<string>,
): Option.Option<string> => {
	const index = rows.indexOf(focused);
	if (index === MISSING) {
		return Option.none();
	}
	const later = rows.slice(index + STEP);
	const earlier = [...rows.slice(START, index)].reverse();
	return Option.fromNullable(
		[...later, ...earlier].find((row) => row !== focused && present.has(row)),
	);
};

/**
 * Focus keys to try after a rebuild, best first: the same control, the row's text, the same
 * control or text on the row that took the focused row's place, then the list's home control.
 * Pointer focus only ever returns to the exact control.
 */
const focusCandidates = (snapshot: FocusSnapshot, present: ReadonlySet<string>): string[] => {
	const exact = focusKey(snapshot.control, snapshot.row);
	if (!snapshot.keyboard) {
		return [exact];
	}
	const successor = Option.flatMap(snapshot.row, (row) => fallbackRow(snapshot.rows, row, present));
	const rowControls = (row: Option.Option<string>): string[] =>
		Option.match(row, {
			onNone: () => [],
			onSome: (id) => [focusKey(snapshot.control, Option.some(id)), focusKey(TEXT_CONTROL, row)],
		});
	return [
		exact,
		...Option.toArray(snapshot.row).map((row) => focusKey(TEXT_CONTROL, Option.some(row))),
		...rowControls(successor),
		...Option.toArray(snapshot.home).map((home) => focusKey(home, Option.none())),
	];
};

export { focusCandidates, focusKey, numberRepeats, type FocusSnapshot };
