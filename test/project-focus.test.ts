import { describe, expect, it } from 'vitest';
import { hasFocusedField, isFocusedValue, withFocusedField } from '../src/project-focus';

const note = '---\nStatus:\ntavern: project\n---\n# A\n';
const crlfNote = '---\r\nStatus:\r\ntavern: project\r\n---\r\n# A\r\n';

describe('project focus frontmatter', () => {
	it('reads focused values', () => {
		expect(isFocusedValue('true')).toBe(true);
		expect(isFocusedValue(' True ')).toBe(true);
		expect(isFocusedValue('false')).toBe(false);
		expect(isFocusedValue(undefined)).toBe(false);
	});

	it('detects the field only inside frontmatter', () => {
		expect(hasFocusedField(note)).toBe(false);
		expect(hasFocusedField('---\nfocused: false\n---\n')).toBe(true);
		expect(hasFocusedField('---\ntavern: project\n---\nfocused: true\n')).toBe(false);
	});

	it('inserts the field before the closing fence', () => {
		expect(withFocusedField(note, false)).toBe(
			'---\nStatus:\ntavern: project\nfocused: false\n---\n# A\n',
		);
	});

	it('replaces an existing value in place', () => {
		expect(withFocusedField('---\nfocused: false\ntavern: project\n---\n', true)).toBe(
			'---\nfocused: true\ntavern: project\n---\n',
		);
	});

	it('detects and edits the field in a CRLF note while preserving line endings', () => {
		expect(hasFocusedField(crlfNote)).toBe(false);
		expect(withFocusedField(crlfNote, false)).toBe(
			'---\r\nStatus:\r\ntavern: project\r\nfocused: false\r\n---\r\n# A\r\n',
		);
		expect(hasFocusedField('---\r\nfocused: false\r\n---\r\n')).toBe(true);
		expect(withFocusedField('---\r\nfocused: false\r\ntavern: project\r\n---\r\n', true)).toBe(
			'---\r\nfocused: true\r\ntavern: project\r\n---\r\n',
		);
	});

	it('leaves markdown without frontmatter unchanged', () => {
		expect(withFocusedField('# A\n', true)).toBe('# A\n');
		expect(withFocusedField('# A\r\n', true)).toBe('# A\r\n');
	});
});
