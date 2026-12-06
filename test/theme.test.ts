// eslint-disable-next-line import/no-nodejs-modules
import { readFileSync } from 'node:fs';

const stylesheet = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
	.replace(/\/\*[\s\S]*?\*\//g, '')
	.replace(/white-space/g, '');

/** A colour function call with up to two levels of nested parentheses in its arguments. */
const COLOUR_FUNCTION =
	/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/gi;
const RELATIVE_FROM_VARIABLE = /^\s*from\s+var\(--[\w-]+\)/;

/**
 * Colour functions other than relative colours derived from a theme variable, and relative
 * colours that replace every channel with a number (a literal in disguise).
 */
const literalColourFunctions = (): string[] =>
	[...stylesheet.matchAll(COLOUR_FUNCTION)]
		.filter(([, args = '']) => {
			if (!RELATIVE_FROM_VARIABLE.test(args)) {
				return true;
			}
			const channels = args.replace(RELATIVE_FROM_VARIABLE, '').replace(/var\(--[\w-]+\)/g, '');
			return !/(?<![-\w])[a-z](?![-\w(])/i.test(channels);
		})
		.map(([call]) => call);

describe('theme stylesheet', () => {
	it('takes every colour from the Obsidian theme instead of colour literals', () => {
		expect(stylesheet.match(/#[\da-f]{3,8}\b/gi) ?? []).toEqual([]);
		expect(literalColourFunctions()).toEqual([]);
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
