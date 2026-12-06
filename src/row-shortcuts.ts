import { Option } from 'effect';

/** A keyboard action on the task row that has keyboard focus. */
type RowShortcut = 'move-down' | 'move-up' | 'toggle-queue';

/** The parts of a key event that decide whether it is a row shortcut. */
type ShortcutKey = Pick<
	KeyboardEvent,
	'altKey' | 'ctrlKey' | 'isComposing' | 'key' | 'keyCode' | 'metaKey' | 'repeat' | 'shiftKey'
>;

/** The parts of the focused element that decide whether keys type text into it. */
type ShortcutTarget = { isContentEditable?: boolean; tagName: string; type?: string };

/** Key code browsers report while an input method is composing. */
const COMPOSING_KEY_CODE = 229;

/** Whether keys pressed in this element type text, so they are never row shortcuts. */
const isTextEntry = (target: ShortcutTarget): boolean =>
	target.tagName === 'TEXTAREA' ||
	target.isContentEditable === true ||
	(target.tagName === 'INPUT' && target.type !== 'checkbox');

const hasModifier = (event: ShortcutKey): boolean =>
	event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;

const altOnly = (event: ShortcutKey): boolean =>
	event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

const ALT_MOVES: ReadonlyMap<string, RowShortcut> = new Map([
	['ArrowDown', 'move-down'],
	['ArrowUp', 'move-up'],
]);

/**
 * The row shortcut a key press asks for: `q` toggles focus-queue membership and Alt+ArrowUp or
 * Alt+ArrowDown moves the task. Keys typed into text, keys pressed while composing, keys held
 * with any other modifier combination and the auto-repeat of a held Q are never shortcuts.
 */
const rowShortcut = (event: ShortcutKey, target: ShortcutTarget): Option.Option<RowShortcut> => {
	if (isTextEntry(target) || event.isComposing || event.keyCode === COMPOSING_KEY_CODE) {
		return Option.none();
	}
	// Holding Q toggles once: the key's auto-repeat would flip the task back and forth.
	if (!hasModifier(event) && event.key.toLowerCase() === 'q') {
		return Option.liftPredicate('toggle-queue' as const, () => !event.repeat);
	}
	if (altOnly(event)) {
		return Option.fromNullable(ALT_MOVES.get(event.key));
	}
	return Option.none();
};

export { rowShortcut, type RowShortcut };
