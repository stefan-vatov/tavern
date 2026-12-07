import { Option } from 'effect';

/** Line breaks, with the spaces and tabs around them, as pasted or dropped into a task line. */
const LINE_BREAK = /[ \t]*[\r\n\u2028\u2029]+[ \t]*/g;
const START = 0;

/**
 * A task's text kept on one Markdown line: each line break, with the blanks around it, becomes a
 * single space. `caret` moves with the text before it, so typing continues where it was.
 */
const singleLine = (text: string, caret: number): { caret: number; text: string } => ({
	caret: text.slice(START, caret).replace(LINE_BREAK, ' ').length,
	text: text.replace(LINE_BREAK, ' '),
});

/** Inserted text kept on one line, or none when it already is. */
export const oneLineInsert = (text: string): Option.Option<string> =>
	Option.filter(Option.some(singleLine(text, text.length).text), (line) => line !== text);

/** Where each line break, with the blanks around it, sits in a task's text, last first. */
export const lineBreaks = (text: string): { end: number; start: number }[] =>
	Array.from(text.matchAll(LINE_BREAK), (match) => ({
		end: match.index + match[START].length,
		start: match.index,
	})).reverse();

export default singleLine;
