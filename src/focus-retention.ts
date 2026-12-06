import { Option } from 'effect';
import { revealDelta } from './detail-scroll';
import { focusCandidates, focusKey, numberRepeats, type FocusSnapshot } from './focus-order';

/** Names what a focusable control does, such as `check` on a task row or `card:global`. */
const FOCUS_KEY = 'data-focus-key';
/** On a row or a control: the standalone control that takes focus when nothing closer is left. */
const FOCUS_HOME = 'data-focus-home';

/**
 * Describes a task row by what it shows, such as its list, section and text, so the same task
 * is recognised after a rebuild even when a write renumbered it. Rows without a task have none.
 */
type RowIdentity = (row: HTMLElement) => Option.Option<string>;

const isRow = (element: Element): element is HTMLElement =>
	element.hasClass('tavern-project-task') || element.hasClass('tavern-focus-task');

const rowOf = (element: HTMLElement): Option.Option<HTMLElement> =>
	Option.fromNullable(
		element.closest<HTMLElement>('.tavern-project-task') ??
			element.closest<HTMLElement>('.tavern-focus-task'),
	);

const listRows = (row: HTMLElement): HTMLElement[] =>
	Array.from(row.parentElement?.children ?? []).filter(isRow);

/** The identity of every task row inside `root`, numbered in document order. */
const rowIdentities = (root: HTMLElement, describe: RowIdentity): Map<HTMLElement, string> => {
	const described = [
		...Array.from(root.querySelectorAll<HTMLElement>('.tavern-project-task')),
		...Array.from(root.querySelectorAll<HTMLElement>('.tavern-focus-task')),
	].flatMap((row) => Option.toArray(Option.map(describe(row), (text) => [row, text] as const)));
	const numbered = numberRepeats(described.map(([, text]) => text));
	return new Map(described.map(([row], index) => [row, numbered[index] ?? '']));
};

/** Records the focused control inside `root`, if any, before `root` is rebuilt. */
const captureFocus = (root: HTMLElement, describe: RowIdentity): Option.Option<FocusSnapshot> =>
	Option.fromNullable(root.ownerDocument.activeElement as HTMLElement | null).pipe(
		Option.filter((element) => root.contains(element)),
		Option.flatMap((element) =>
			Option.map(Option.fromNullable(element.getAttribute(FOCUS_KEY)), (control) => {
				const row = rowOf(element);
				const identities = rowIdentities(root, describe);
				const identity = (rowEl: HTMLElement): Option.Option<string> =>
					Option.fromNullable(identities.get(rowEl));
				return {
					control,
					home: Option.fromNullable(element.getAttribute(FOCUS_HOME)).pipe(
						Option.orElse(() =>
							Option.flatMap(row, (rowEl) => Option.fromNullable(rowEl.getAttribute(FOCUS_HOME))),
						),
					),
					keyboard: element.matches(':focus-visible'),
					row: Option.flatMap(row, identity),
					rows: Option.match(row, {
						onNone: () => [],
						onSome: (rowEl) => listRows(rowEl).flatMap((item) => Option.toArray(identity(item))),
					}),
				};
			}),
		),
	);

/** Every tagged control inside `root` by focus key, and the rows that are present. */
const focusableControls = (
	root: HTMLElement,
	describe: RowIdentity,
): { elements: Map<string, HTMLElement>; present: Set<string> } => {
	const identities = rowIdentities(root, describe);
	const elements = new Map<string, HTMLElement>();
	const present = new Set<string>();
	for (const element of Array.from(root.querySelectorAll<HTMLElement>(`[${FOCUS_KEY}]`))) {
		const row = Option.flatMap(rowOf(element), (rowEl) =>
			Option.fromNullable(identities.get(rowEl)),
		);
		Option.map(row, (id) => present.add(id));
		const key = focusKey(element.getAttribute(FOCUS_KEY) ?? '', row);
		if (!elements.has(key)) {
			elements.set(key, element);
		}
	}
	return { elements, present };
};

/** Puts focus back after a rebuild of `root`, without scrolling. */
const restoreFocus = (
	root: HTMLElement,
	snapshot: Option.Option<FocusSnapshot>,
	describe: RowIdentity,
): void => {
	Option.map(snapshot, (saved) => {
		const { elements, present } = focusableControls(root, describe);
		focusCandidates(saved, present).some((key) =>
			Option.match(Option.fromNullable(elements.get(key)), {
				onNone: () => false,
				onSome: (element) => {
					element.focus({ preventScroll: true });
					return element.ownerDocument.activeElement === element;
				},
			}),
		);
	});
};

const NO_PADDING = 0;
/** A scroll padding in pixels; `auto` and other keywords count as none. */
const paddingOf = (value: string): number => Number.parseFloat(value) || NO_PADDING;

/**
 * Restoring focus never scrolls, so a keyboard-focused control can end up under a stuck header or
 * outside the scroller. This scrolls `scroller` just far enough to show its row again, honouring
 * the scroller's scroll padding, the room stuck headers take.
 */
const revealFocus = (root: HTMLElement, scroller: HTMLElement): void => {
	const active = Option.fromNullable(root.ownerDocument.activeElement as HTMLElement | null).pipe(
		Option.filter((element) => root.contains(element) && element.matches(':focus-visible')),
	);
	Option.map(
		Option.all([active, Option.fromNullable(root.ownerDocument.defaultView)]),
		([element, view]) => {
			const style = view.getComputedStyle(scroller);
			const box = scroller.getBoundingClientRect();
			const target = Option.getOrElse(rowOf(element), () => element).getBoundingClientRect();
			scroller.scrollTop += revealDelta(target, {
				bottom: box.bottom - paddingOf(style.scrollPaddingBottom),
				top: box.top + paddingOf(style.scrollPaddingTop),
			});
		},
	);
};

export { captureFocus, FOCUS_HOME, FOCUS_KEY, restoreFocus, revealFocus };
