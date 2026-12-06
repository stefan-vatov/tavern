import { Option } from 'effect';

/** A single-key action on the task row that has keyboard focus. */
type RowShortcut = 'toggle-queue';

/** The parts of a key event that decide whether it is a row shortcut. */
type ShortcutKey = Pick<
	KeyboardEvent,
	'altKey' | 'ctrlKey' | 'isComposing' | 'key' | 'keyCode' | 'metaKey' | 'shiftKey'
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

/**
 * The row shortcut a key press asks for: `q` toggles focus-queue membership. Keys typed into
 * text, keys pressed while composing, and keys held with a modifier are never shortcuts.
 */
const rowShortcut = (event: ShortcutKey, target: ShortcutTarget): Option.Option<RowShortcut> => {
	if (isTextEntry(target) || event.isComposing || event.keyCode === COMPOSING_KEY_CODE) {
		return Option.none();
	}
	if (!hasModifier(event) && event.key.toLowerCase() === 'q') {
		return Option.some('toggle-queue');
	}
	return Option.none();
};

export { rowShortcut, type RowShortcut };
