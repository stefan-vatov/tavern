import { Option } from 'effect';
import { rowShortcut } from '../src/row-shortcuts';

type ShortcutKey = Pick<
	KeyboardEvent,
	'altKey' | 'ctrlKey' | 'isComposing' | 'key' | 'keyCode' | 'metaKey' | 'repeat' | 'shiftKey'
>;

const key = (overrides: Partial<ShortcutKey> = {}): ShortcutKey => ({
	altKey: false,
	ctrlKey: false,
	isComposing: false,
	key: 'q',
	keyCode: 81,
	metaKey: false,
	repeat: false,
	shiftKey: false,
	...overrides,
});
const span = { isContentEditable: false, tagName: 'SPAN' };

describe('rowShortcut', () => {
	it('should toggle the queue for a plain q in either case', () => {
		expect(rowShortcut(key(), span)).toStrictEqual(Option.some('toggle-queue'));
		expect(rowShortcut(key({ key: 'Q' }), { tagName: 'BUTTON' })).toStrictEqual(
			Option.some('toggle-queue'),
		);
		expect(rowShortcut(key(), { tagName: 'INPUT', type: 'checkbox' })).toStrictEqual(
			Option.some('toggle-queue'),
		);
	});

	it('should ignore the auto-repeat of a held q but keep repeating moves', () => {
		expect(rowShortcut(key({ repeat: true }), span)).toStrictEqual(Option.none());
		expect(rowShortcut(key({ altKey: true, key: 'ArrowDown', repeat: true }), span)).toStrictEqual(
			Option.some('move-down'),
		);
	});

	it('should ignore q with any modifier', () => {
		for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
			expect(rowShortcut(key({ [modifier]: true }), span)).toStrictEqual(Option.none());
		}
	});

	it('should ignore q while text is being typed or composed', () => {
		expect(rowShortcut(key(), { tagName: 'INPUT', type: 'text' })).toStrictEqual(Option.none());
		expect(rowShortcut(key(), { tagName: 'INPUT' })).toStrictEqual(Option.none());
		expect(rowShortcut(key(), { tagName: 'TEXTAREA' })).toStrictEqual(Option.none());
		expect(rowShortcut(key(), { isContentEditable: true, tagName: 'DIV' })).toStrictEqual(
			Option.none(),
		);
		expect(rowShortcut(key({ isComposing: true }), span)).toStrictEqual(Option.none());
		expect(rowShortcut(key({ keyCode: 229 }), span)).toStrictEqual(Option.none());
	});

	it('should move the task with Alt and an up or down arrow only', () => {
		expect(rowShortcut(key({ altKey: true, key: 'ArrowUp' }), span)).toStrictEqual(
			Option.some('move-up'),
		);
		expect(rowShortcut(key({ altKey: true, key: 'ArrowDown' }), span)).toStrictEqual(
			Option.some('move-down'),
		);
		expect(rowShortcut(key({ key: 'ArrowDown' }), span)).toStrictEqual(Option.none());
		expect(rowShortcut(key({ altKey: true, key: 'ArrowLeft' }), span)).toStrictEqual(Option.none());
		expect(rowShortcut(key({ altKey: true, key: 'q' }), span)).toStrictEqual(Option.none());
		for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey'] as const) {
			expect(
				rowShortcut(key({ altKey: true, key: 'ArrowUp', [modifier]: true }), span),
			).toStrictEqual(Option.none());
		}
		expect(
			rowShortcut(key({ altKey: true, key: 'ArrowUp' }), { tagName: 'INPUT', type: 'text' }),
		).toStrictEqual(Option.none());
	});

	it('should ignore other keys', () => {
		expect(rowShortcut(key({ key: 'w' }), span)).toStrictEqual(Option.none());
	});
});
