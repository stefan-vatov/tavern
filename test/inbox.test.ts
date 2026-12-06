/* eslint-disable eslint/no-magic-numbers */
import { Effect, Either, Option } from 'effect';
import {
	INBOX_MARKDOWN,
	INBOX_TASK_MIME,
	inboxPath,
	inboxUnavailableMessage,
	isInboxNote,
	TASK_QUEUE_KEY_MIME,
	taskDragKeyMime,
	taskFilterCopy,
} from '../src/inbox';
import {
	buildProjectLibrary,
	inboxTaskBySelectionKey,
	isInboxPath,
	noteOpenTaskCount,
	taskNotes,
	taskSelectionKey,
} from '../src/project-library';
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

describe('inbox page copy', () => {
	it('asks for a project folder when there is none', () => {
		expect(inboxUnavailableMessage([], null)).toBe(
			'Choose a project folder in Tavern settings to use the inbox.',
		);
	});

	it('reports a creation failure', () => {
		expect(inboxUnavailableMessage(['04_Projects'], 'Could not create 04_Projects/Inbox.md.')).toBe(
			'Could not create 04_Projects/Inbox.md.',
		);
	});

	it('explains a note at the inbox path that is not an inbox', () => {
		expect(inboxUnavailableMessage(['04_Projects'], null)).toBe(
			'04_Projects/Inbox.md is not a Tavern inbox. Add "tavern: inbox" to its frontmatter.',
		);
	});

	it('marks inbox drags apart from project task drags', () => {
		expect(taskDragKeyMime({ frontmatter: { tavern: 'inbox' } })).toBe(INBOX_TASK_MIME);
		expect(taskDragKeyMime({ frontmatter: { tavern: 'project' } })).toBe(TASK_QUEUE_KEY_MIME);
		expect(INBOX_TASK_MIME).not.toBe(TASK_QUEUE_KEY_MIME);
	});

	it('labels the task filter for the inbox or a project', () => {
		expect(taskFilterCopy({ frontmatter: { tavern: 'inbox' } })).toEqual({
			label: 'Filter inbox tasks',
			placeholder: 'Filter the inbox...',
		});
		expect(taskFilterCopy({ frontmatter: { tavern: 'project' } })).toEqual({
			label: 'Filter project tasks',
			placeholder: 'Filter this project...',
		});
	});
});

describe('inbox task lookup', () => {
	const NESTED_INBOX =
		'---\ntavern: inbox\n---\n# Inbox\n\n## Tasks\n\n- [ ] Call the plumber\n  - [ ] Find the valve\n\n## Done\n\n- [x] Buy stamps\n';
	const library = Effect.runSync(
		buildProjectLibrary({
			files: [
				{ markdown: NESTED_INBOX, path: '04_Projects/Inbox.md' },
				{ markdown: PROJECT, path: '04_Projects/Pi.md' },
			],
			folders: ['04_Projects'],
		}),
	);
	const withoutInbox = { projects: library.projects };

	it('acts on the inbox before the projects', () => {
		expect(taskNotes(library).map((note) => note.path)).toEqual([
			'04_Projects/Inbox.md',
			'04_Projects/Pi.md',
		]);
		expect(taskNotes(withoutInbox).map((note) => note.path)).toEqual(['04_Projects/Pi.md']);
	});

	it('counts open tasks, nested ones included', () => {
		expect(noteOpenTaskCount(library.inbox)).toBe(2);
		expect(noteOpenTaskCount(library.projects[0])).toBe(1);
		expect(noteOpenTaskCount(undefined)).toBe(0);
	});

	it('finds a dragged inbox task by its selection key only in the inbox', () => {
		const [projectTask] = library.projects[0]!.note.sections[0]!.tasks;
		const projectKey = taskSelectionKey({
			...projectTask!,
			projectPath: '04_Projects/Pi.md',
			projectTitle: 'Pi',
		});
		const child = library.inbox!.note.sections[0]!.tasks[1]!;
		const childKey = taskSelectionKey({
			...child,
			projectPath: '04_Projects/Inbox.md',
			projectTitle: 'Inbox',
		});

		expect(Option.map(inboxTaskBySelectionKey(library, childKey), (task) => task.text)).toEqual(
			Option.some('Find the valve'),
		);
		expect(inboxTaskBySelectionKey(library, projectKey)).toEqual(Option.none());
		expect(inboxTaskBySelectionKey(withoutInbox, childKey)).toEqual(Option.none());
	});

	it('recognises the inbox path', () => {
		expect(isInboxPath(library, '04_Projects/Inbox.md')).toBe(true);
		expect(isInboxPath(library, '04_Projects/Pi.md')).toBe(false);
		expect(isInboxPath(withoutInbox, '04_Projects/Inbox.md')).toBe(false);
	});
});
