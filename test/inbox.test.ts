/* eslint-disable eslint/no-magic-numbers */
import { Effect, Either, Option } from 'effect';
import { INBOX_MARKDOWN, inboxPath, isInboxNote } from '../src/inbox';
import { buildProjectLibrary } from '../src/project-library';
import { parseProjectNote } from '../src/project-note';

const PROJECT = '---\ntavern: project\n---\n# Pi\n\n## Backlog\n\n- [ ] Build board\n';
const INBOX = '---\ntavern: inbox\n---\n# Inbox\n\n## Tasks\n\n- [ ] Call the plumber\n';

describe('inboxPath', () => {
	it('places the inbox at the root of the first project folder', () => {
		expect(inboxPath(['04_Projects', 'Archive'])).toEqual(Option.some('04_Projects/Inbox.md'));
	});

	it('normalizes separators and surrounding slashes', () => {
		expect(inboxPath([' /Work\\Projects/ '])).toEqual(Option.some('Work/Projects/Inbox.md'));
	});

	it('uses the vault root for an empty folder', () => {
		expect(inboxPath([''])).toEqual(Option.some('Inbox.md'));
	});

	it('has no inbox without a project folder', () => {
		expect(inboxPath([])).toEqual(Option.none());
	});
});

describe('inbox note', () => {
	it('creates a parseable note with one empty capture section', () => {
		const note = Effect.runSync(parseProjectNote(INBOX_MARKDOWN));

		expect(isInboxNote(note)).toBe(true);
		expect(note.title).toBe('Inbox');
		expect(note.sections.map((section) => [section.name, section.tasks.length])).toEqual([
			['Tasks', 0],
		]);
	});

	it('is distinguished from projects by its tavern frontmatter', () => {
		expect(isInboxNote(Effect.runSync(parseProjectNote(PROJECT)))).toBe(false);
		expect(isInboxNote({ frontmatter: { tavern: 'inbox' } })).toBe(true);
	});

	it('still rejects notes that are neither projects nor the inbox', () => {
		const parsed = Effect.runSync(
			Effect.either(parseProjectNote('---\ntavern: scene\n---\n## Tasks\n')),
		);

		expect(Either.isLeft(parsed)).toBe(true);
	});
});

describe('library with an inbox', () => {
	const build = (files: Record<string, string>, folders = ['04_Projects']) =>
		Effect.runSync(
			buildProjectLibrary({
				files: Object.entries(files).map(([path, markdown]) => ({ markdown, path })),
				folders,
			}),
		);

	it('keeps the inbox out of the projects', () => {
		const library = build({ '04_Projects/Inbox.md': INBOX, '04_Projects/Pi.md': PROJECT });

		expect(library.projects.map((project) => project.path)).toEqual(['04_Projects/Pi.md']);
		expect(library.inbox?.path).toBe('04_Projects/Inbox.md');
		expect(library.inbox?.note.sections[0]?.tasks.map((task) => task.text)).toEqual([
			'Call the plumber',
		]);
	});

	it('ignores inbox notes away from the inbox path', () => {
		const library = build({ '04_Projects/Area/Inbox.md': INBOX, '04_Projects/Pi.md': PROJECT });

		expect(library.inbox).toBeUndefined();
		expect(library.projects).toHaveLength(1);
	});

	it('does not treat a project at the inbox path as the inbox', () => {
		const library = build({ '04_Projects/Inbox.md': PROJECT });

		expect(library.inbox).toBeUndefined();
		expect(library.projects.map((project) => project.path)).toEqual(['04_Projects/Inbox.md']);
	});

	it('uses the first project folder only', () => {
		const library = build({ 'Archive/Inbox.md': INBOX }, ['04_Projects', 'Archive']);

		expect(library.inbox).toBeUndefined();
	});
});
