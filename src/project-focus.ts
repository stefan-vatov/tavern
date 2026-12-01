/* eslint-disable eslint/no-magic-numbers, eslint/no-ternary */
const FOCUSED_KEY = 'focused';
const FRONTMATTER_FENCE = '---';
const FOCUSED_LINE_PATTERN = /^focused\s*:/i;

const isFocusedValue = (value: string | undefined): boolean =>
	value?.trim().toLowerCase() === 'true';

const frontmatterEnd = (lines: string[]): number =>
	lines[0] === FRONTMATTER_FENCE ? lines.indexOf(FRONTMATTER_FENCE, 1) : -1;

const hasFocusedField = (markdown: string): boolean => {
	const lines = markdown.split('\n');
	const end = frontmatterEnd(lines);
	return end !== -1 && lines.slice(1, end).some((line) => FOCUSED_LINE_PATTERN.test(line));
};

/**
 * Sets `focused: true|false` inside existing frontmatter, replacing a present
 * line or inserting one just before the closing fence. Markdown without
 * frontmatter is returned unchanged.
 */
const withFocusedField = (markdown: string, focused: boolean): string => {
	const lines = markdown.split('\n');
	const end = frontmatterEnd(lines);
	if (end === -1) {
		return markdown;
	}
	const line = `${FOCUSED_KEY}: ${focused}`;
	const existing = lines
		.slice(1, end)
		.findIndex((candidate) => FOCUSED_LINE_PATTERN.test(candidate));
	if (existing === -1) {
		return [...lines.slice(0, end), line, ...lines.slice(end)].join('\n');
	}
	return lines.map((candidate, index) => (index === existing + 1 ? line : candidate)).join('\n');
};

export { hasFocusedField, isFocusedValue, withFocusedField };
