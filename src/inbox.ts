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

export { INBOX_MARKDOWN, inboxPath, isInboxNote, TAVERN_INBOX_FRONTMATTER };
