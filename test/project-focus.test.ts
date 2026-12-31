import { describe, expect, it } from 'vitest';
import { hasFocusedField, isFocusedValue, withFocusedField } from '../src/project-focus';

describe('project focus values', () => {
	it('reads focused values', () => {
		expect(isFocusedValue('true')).toBe(true);
		expect(isFocusedValue(' True ')).toBe(true);
		expect(isFocusedValue('false')).toBe(false);
		expect(isFocusedValue(undefined)).toBe(false);
	});
});

describe.each([
	{ ending: '\n', name: 'LF' },
	{ ending: '\r\n', name: 'CRLF' },
])('project focus frontmatter with $name line endings', ({ ending }) => {
	const note = ['---', 'Status:', 'tavern: project', '---', '# A', ''].join(ending);

	it('detects the field only inside frontmatter', () => {
		expect(hasFocusedField(note)).toBe(false);
		expect(hasFocusedField(['---', 'focused: false', '---', ''].join(ending))).toBe(true);
		expect(
			hasFocusedField(['---', 'tavern: project', '---', 'focused: true', ''].join(ending)),
		).toBe(false);
	});

	it('inserts the field before the closing fence', () => {
		expect(withFocusedField(note, false)).toBe(
			['---', 'Status:', 'tavern: project', 'focused: false', '---', '# A', ''].join(ending),
		);
	});

	it.each([true, false])('replaces an existing value with %s in place', (focused) => {
		const source = ['---', `focused: ${!focused}`, 'tavern: project', '---', '# A', ''].join(
			ending,
		);
		expect(withFocusedField(source, focused)).toBe(
			['---', `focused: ${focused}`, 'tavern: project', '---', '# A', ''].join(ending),
		);
	});

	it('preserves the absence of a final newline', () => {
		const source = ['---', 'tavern: project', '---'].join(ending);
		expect(withFocusedField(source, true)).toBe(
			['---', 'tavern: project', 'focused: true', '---'].join(ending),
		);
	});

	it.each([
		['# A', ''],
		['---', 'tavern: project', 'focused: true', ''],
	])('leaves markdown without complete frontmatter unchanged: %j', (...lines) => {
		const source = lines.join(ending);
		expect(hasFocusedField(source)).toBe(false);
		expect(withFocusedField(source, true)).toBe(source);
	});
});
