/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { detailPageKey, restoredScrollTop } from '../src/detail-scroll';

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
});
