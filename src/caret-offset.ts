import { Option } from 'effect';

/** A caret position inside rendered text: which text node, and how far into it. */
type RenderedCaret = { readonly node: number; readonly offset: number };

const START = 0;

/**
 * The caret offset in a task's source text for a click that landed in its rendered label. The
 * label must show exactly the source text (plain text, split over any number of text nodes);
 * when it shows something else, such as link labels instead of Markdown, there is no reliable
 * mapping and the caller keeps its fallback.
 */
const caretOffsetInText = (
	source: string,
	rendered: readonly string[],
	caret: RenderedCaret,
): Option.Option<number> => {
	if (rendered.join('') !== source) {
		return Option.none();
	}
	return Option.map(Option.fromNullable(rendered[caret.node]), (text) =>
		rendered
			.slice(START, caret.node)
			.reduce(
				(before, preceding) => before + preceding.length,
				Math.min(Math.max(caret.offset, START), text.length),
			),
	);
};

export { caretOffsetInText, type RenderedCaret };
