import { describe, expect, it } from 'vitest';
import { hasFocusedField, isFocusedValue, withFocusedField } from '../src/project-focus';

const note = '---\nStatus:\ntavern: project\n---\n# A\n';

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

	it('leaves markdown without frontmatter unchanged', () => {
		expect(withFocusedField('# A\n', true)).toBe('# A\n');
	});
});
