/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import {
	anchoredScrollTop,
	detailPageKey,
	restoredScrollTop,
	revealDelta,
	scrollSlack,
} from '../src/detail-scroll';

describe('detail scroll', () => {
	it('keys a page by its board page and note path', () => {
		expect(detailPageKey('project', 'Projects/Pi.md')).toBe(
			detailPageKey('project', 'Projects/Pi.md'),
		);
		expect(detailPageKey('project', 'Projects/Pi.md')).not.toBe(
			detailPageKey('project', 'Projects/Blog.md'),
		);
		expect(detailPageKey('global', undefined)).toBe(detailPageKey('global', ''));
		expect(detailPageKey('global', undefined)).not.toBe(detailPageKey('inbox', undefined));
	});

	it('restores the saved position on the same page', () => {
		const key = detailPageKey('global', undefined);
		expect(restoredScrollTop(Option.some({ key, top: 420 }), key)).toBe(420);
	});

	it('starts at the top after navigating or without a saved position', () => {
		const saved = Option.some({ key: detailPageKey('global', undefined), top: 420 });
		expect(restoredScrollTop(saved, detailPageKey('project', 'Projects/Pi.md'))).toBe(0);
		expect(restoredScrollTop(Option.none(), detailPageKey('global', undefined))).toBe(0);
	});

	it('scrolls by however far a rebuild moved the anchored row', () => {
		expect(anchoredScrollTop(600, 400, 457)).toBe(657);
		expect(anchoredScrollTop(600, 400, 361)).toBe(561);
		expect(anchoredScrollTop(0, 300, 300)).toBe(0);
	});

	it('adds only the bottom space a clamped scroll position is missing', () => {
		expect(scrollSlack(148, 600, 452)).toBe(0);
		expect(scrollSlack(148, 543, 452)).toBe(57);
		expect(scrollSlack(0, 300, 452)).toBe(0);
	});
	it('scrolls a row out from under a stuck header or past the bottom, only as far as needed', () => {
		const view = { bottom: 800, top: 140 };
		expect(revealDelta({ bottom: 400, top: 360 }, view)).toBe(0);
		expect(revealDelta({ bottom: 160, top: 120 }, view)).toBe(-20);
		expect(revealDelta({ bottom: 830, top: 790 }, view)).toBe(30);
		// A row taller than the view keeps its top in view.
		expect(revealDelta({ bottom: 1000, top: 300 }, view)).toBe(160);
	});
});
