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

/** A vertical span on screen. */
type Span = { bottom: number; top: number };

/**
 * How far to scroll so a row shows inside the view, the part of a scroller not covered by stuck
 * headers or bars: nothing when it already shows, otherwise just enough to bring it in, keeping its
 * top in view when it is taller than the view.
 */
const revealDelta = (row: Span, view: Span): number => {
	if (row.top < view.top) {
		return row.top - view.top;
	}
	if (row.bottom > view.bottom) {
		return Math.min(row.bottom - view.bottom, row.top - view.top);
	}
	return NO_SLACK;
};

export { anchoredScrollTop, detailPageKey, restoredScrollTop, revealDelta, scrollSlack };
