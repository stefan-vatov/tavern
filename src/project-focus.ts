/* eslint-disable eslint/no-magic-numbers, eslint/no-ternary */
const FOCUSED_KEY = 'focused';
const FRONTMATTER_FENCE = '---';
const FOCUSED_LINE_PATTERN = /^focused\s*:/i;

type Line = { ending: string; raw: string };

const isFocusedValue = (value: string | undefined): boolean =>
	value?.trim().toLowerCase() === 'true';

const linesOf = (markdown: string): Line[] =>
	Array.from(markdown.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g))
		.filter((match) => match[0] !== '')
		.map((match) => ({ ending: match[2] ?? '', raw: match[1] ?? '' }));

const frontmatterEnd = (lines: readonly Line[]): number =>
	lines[0]?.raw === FRONTMATTER_FENCE
		? lines.findIndex((line, index) => index > 0 && line.raw === FRONTMATTER_FENCE)
		: -1;

const hasFocusedField = (markdown: string): boolean => {
	const lines = linesOf(markdown);
	const end = frontmatterEnd(lines);
	return end !== -1 && lines.slice(1, end).some((line) => FOCUSED_LINE_PATTERN.test(line.raw));
};

/**
 * Sets `focused: true|false` inside existing frontmatter, replacing a present
 * line or inserting one just before the closing fence. Markdown without
 * frontmatter is returned unchanged, and existing line endings are preserved.
 */
const withFocusedField = (markdown: string, focused: boolean): string => {
	const lines = linesOf(markdown);
	const end = frontmatterEnd(lines);
	if (end === -1) {
		return markdown;
	}
	const line = `${FOCUSED_KEY}: ${focused}`;
	const existing = lines
		.slice(1, end)
		.findIndex((candidate) => FOCUSED_LINE_PATTERN.test(candidate.raw));
	if (existing === -1) {
		const insertedEnding = lines[end - 1]?.ending ?? '';
		return [...lines.slice(0, end), { ending: insertedEnding, raw: line }, ...lines.slice(end)]
			.map(({ raw, ending }) => `${raw}${ending}`)
			.join('');
	}
	return lines
		.map((candidate, index) => (index === existing + 1 ? { ...candidate, raw: line } : candidate))
		.map(({ raw, ending }) => `${raw}${ending}`)
		.join('');
};

export { hasFocusedField, isFocusedValue, withFocusedField };
