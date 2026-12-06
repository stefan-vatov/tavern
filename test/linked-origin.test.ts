import { Option } from 'effect';
import linkedOrigin from '../src/linked-origin';

const links = [
	{
		source: { path: 'Projects/Studio.md', blockId: 'desk' },
		copies: [{ path: 'Log/2026-12-06.md', blockId: 'desk-copy' }],
		checked: false,
	},
	{
		source: { path: 'Log/2026-12-05.md', blockId: 'walk' },
		copies: [
			{ path: 'Log/2026-12-05.md', blockId: 'walk-2' },
			{ path: 'Projects/Health.md', blockId: 'walk-p' },
		],
		checked: true,
	},
];

describe('linked origin', () => {
	it('names the source note of a linked copy', () => {
		expect(linkedOrigin(links, 'Log/2026-12-06.md', 'block:desk-copy')).toStrictEqual(
			Option.some('Projects/Studio.md'),
		);
	});

	it('names a copy in another note when the task is the source, skipping copies in its own note', () => {
		expect(linkedOrigin(links, 'Log/2026-12-05.md', 'block:walk')).toStrictEqual(
			Option.some('Projects/Health.md'),
		);
		expect(linkedOrigin(links, 'Log/2026-12-05.md', 'block:walk-2')).toStrictEqual(
			Option.some('Projects/Health.md'),
		);
	});

	it('finds nothing for tasks without a block ID or a registered link', () => {
		expect(linkedOrigin(links, 'Log/2026-12-06.md', 'line:4')).toStrictEqual(Option.none());
		expect(linkedOrigin(links, 'Log/2026-12-06.md', 'block:other')).toStrictEqual(Option.none());
		expect(linkedOrigin(links, 'Log/2026-12-07.md', 'block:desk-copy')).toStrictEqual(
			Option.none(),
		);
		expect(linkedOrigin([], 'Log/2026-12-06.md', 'block:desk-copy')).toStrictEqual(Option.none());
	});

	it('finds nothing when every endpoint lies in the same note', () => {
		const local = [
			{
				source: { path: 'Log/a.md', blockId: 'x' },
				copies: [{ path: 'Log/a.md', blockId: 'y' }],
				checked: false,
			},
		];
		expect(linkedOrigin(local, 'Log/a.md', 'block:y')).toStrictEqual(Option.none());
	});
});
