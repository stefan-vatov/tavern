/* eslint-disable import/prefer-default-export */
import { Option } from 'effect';
import type { ProjectNote } from './project-note';

/** Frontmatter value of `tavern` that marks the inbox note. */
const TAVERN_INBOX_FRONTMATTER = 'inbox';
const INBOX_FILE_NAME = 'Inbox.md';
const FIRST_FOLDER_INDEX = 0;
/** Section that receives captured inbox tasks. */
const INBOX_SECTION_NAME = 'Tasks';
/** Body of a newly created inbox note. */
const INBOX_MARKDOWN = `---\ntavern: ${TAVERN_INBOX_FRONTMATTER}\n---\n# Inbox\n\n## ${INBOX_SECTION_NAME}\n`;

const normalizeFolder = (folder: string): string =>
	folder
		.trim()
		.replace(/\\/g, '/')
		.replace(/^\/+|\/+$/g, '');

/** The inbox lives at the root of the first configured project folder. */
const inboxPath = (projectFolders: readonly string[]): Option.Option<string> =>
	Option.fromNullable(projectFolders[FIRST_FOLDER_INDEX]).pipe(
		Option.map((folder) =>
			[normalizeFolder(folder), INBOX_FILE_NAME].filter((part) => part !== '').join('/'),
		),
	);

const isInboxNote = (note: Pick<ProjectNote, 'frontmatter'>): boolean =>
	note.frontmatter.tavern === TAVERN_INBOX_FRONTMATTER;

/** Explains why the inbox page has no inbox to show. */
const inboxUnavailableMessage = (
	projectFolders: readonly string[],
	creationError: string | null,
): string =>
	Option.match(inboxPath(projectFolders), {
		onNone: () => 'Choose a project folder in Tavern settings to use the inbox.',
		onSome: (path) =>
			creationError ?? `${path} is not a Tavern inbox. Add "tavern: inbox" to its frontmatter.`,
	});

/** Drag data type naming a dragged inbox task; only project cards accept it. */
const INBOX_TASK_MIME = 'application/x-tavern-inbox-task';
/** Drag data type naming a dragged project task for the focus queue. */
const TASK_QUEUE_KEY_MIME = 'application/x-tavern-task-key';

/** Inbox drags identify themselves so project tasks cannot be dropped on project cards. */
const taskDragKeyMime = (note: Pick<ProjectNote, 'frontmatter'>): string => {
	if (isInboxNote(note)) {
		return INBOX_TASK_MIME;
	}
	return TASK_QUEUE_KEY_MIME;
};

type TaskFilterCopy = { label: string; placeholder: string };

const PROJECT_FILTER_COPY: TaskFilterCopy = {
	label: 'Filter project tasks',
	placeholder: 'Filter this project...',
};
const INBOX_FILTER_COPY: TaskFilterCopy = {
	label: 'Filter inbox tasks',
	placeholder: 'Filter the inbox...',
};

const taskFilterCopy = (note: Pick<ProjectNote, 'frontmatter'>): TaskFilterCopy => {
	if (isInboxNote(note)) {
		return INBOX_FILTER_COPY;
	}
	return PROJECT_FILTER_COPY;
};

export {
	INBOX_MARKDOWN,
	INBOX_TASK_MIME,
	inboxPath,
	inboxUnavailableMessage,
	isInboxNote,
	TAVERN_INBOX_FRONTMATTER,
	TASK_QUEUE_KEY_MIME,
	taskDragKeyMime,
	taskFilterCopy,
};
