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

export default singleLine;
