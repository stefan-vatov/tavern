/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import singleLine, { lineBreaks, oneLineInsert } from '../src/single-line';

describe('single line', () => {
	it('leaves text without line breaks and its caret alone', () => {
		expect(singleLine('Write the post', 5)).toEqual({ caret: 5, text: 'Write the post' });
		expect(singleLine('', 0)).toEqual({ caret: 0, text: '' });
	});

	it('turns each line break and the blanks around it into one space', () => {
		expect(singleLine('Write\nthe post', 14)).toEqual({ caret: 14, text: 'Write the post' });
		expect(singleLine('Write  \r\n\t the\r\rpost', 0)).toEqual({
			caret: 0,
			text: 'Write the post',
		});
		expect(singleLine('one\u2028two\u2029three', 0).text).toBe('one two three');
	});

	it('moves the caret with the text before it', () => {
		// Pasting "b\n  c" after "a " leaves the caret after "c".
		expect(singleLine('a b\n  c d', 7)).toEqual({ caret: 5, text: 'a b c d' });
		// A caret inside the blanks of a break lands after the space that replaces them.
		expect(singleLine('a \n b', 3)).toEqual({ caret: 2, text: 'a b' });
	});

	it('lists the line breaks with their blanks, last first', () => {
		expect(lineBreaks('Write the post')).toEqual([]);
		expect(lineBreaks('ご\nは')).toEqual([{ end: 2, start: 1 }]);
		expect(lineBreaks('a \r\n b\u2028c')).toEqual([
			{ end: 7, start: 6 },
			{ end: 5, start: 1 },
		]);
	});

	it('offers inserted text on one line only when it held a line break', () => {
		expect(oneLineInsert('plain words')).toEqual(Option.none());
		expect(oneLineInsert('')).toEqual(Option.none());
		expect(oneLineInsert('L1\r\n\tL2')).toEqual(Option.some('L1 L2'));
	});
});
