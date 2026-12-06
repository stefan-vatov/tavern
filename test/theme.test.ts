// eslint-disable-next-line import/no-nodejs-modules
import { readFileSync } from 'node:fs';

const stylesheet = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
	.replace(/\/\*[\s\S]*?\*\//g, '')
	.replace(/white-space/g, '');

describe('theme stylesheet', () => {
	it('takes every colour from the Obsidian theme instead of colour literals', () => {
		expect(stylesheet.match(/#[\da-f]{3,8}\b/gi) ?? []).toEqual([]);
		expect(stylesheet.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi) ?? []).toEqual(
			[],
		);
		expect(
			stylesheet.match(
				/:[^;{}]*(?<![-\w])(?:white|black|gr[ae]y|silver|red|green|blue|yellow|orange|purple|pink|navy|teal)(?![-\w])/gi,
			) ?? [],
		).toEqual([]);
	});

	it("uses the user's Obsidian fonts instead of a font stack of its own", () => {
		expect(
			[...stylesheet.matchAll(/font-family:\s*([^;]+);/g)]
				.map(([, family = '']) => family.trim())
				.filter((family) => !/^(?:inherit|var\(--font-(?:interface|monospace)\))$/.test(family)),
		).toEqual([]);
		expect(stylesheet.match(/\bfont:(?!\s*inherit;)[^;]+;/g) ?? []).toEqual([]);
	});
});
