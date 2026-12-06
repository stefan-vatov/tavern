import { Option } from 'effect';

const PAGE_TOP = 0;

/** A detail pane scroll position and the page it belongs to. */
type DetailScroll = { key: string; top: number };

/** Identifies a detail page: the board page plus the note it shows, if any. */
const detailPageKey = (page: string, path: string | undefined): string =>
	JSON.stringify([page, path ?? '']);

/** A rebuilt pane keeps its saved position on the same page and starts at the top after navigating. */
const restoredScrollTop = (saved: Option.Option<DetailScroll>, key: string): number =>
	saved.pipe(
		Option.filter((scroll) => scroll.key === key),
		Option.match({ onNone: () => PAGE_TOP, onSome: (scroll) => scroll.top }),
	);

/** Scroll that brings a row back to the viewport position it had before a rebuild moved it. */
const anchoredScrollTop = (scrollTop: number, anchorTop: number, rowTop: number): number =>
	scrollTop + rowTop - anchorTop;

const NO_SLACK = 0;

/**
 * Extra bottom space a rebuilt list needs so it can still scroll to `scrollTop`: a section that
 * collapsed at the bottom would otherwise clamp the scroll and move the clicked header.
 */
const scrollSlack = (scrollTop: number, scrollHeight: number, clientHeight: number): number =>
	Math.max(NO_SLACK, scrollTop - Math.max(NO_SLACK, scrollHeight - clientHeight));

export { anchoredScrollTop, detailPageKey, restoredScrollTop, scrollSlack };
