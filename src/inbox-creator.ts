/* eslint-disable eslint/new-cap, import/prefer-default-export */
import { Data, Effect, Option } from 'effect';
import type { App } from 'obsidian';
import { ensureFolder } from './daily-note-creator';
import { INBOX_MARKDOWN, inboxPath } from './inbox';
import { parentFolderPath } from './project-library';

class InboxCreateError extends Data.TaggedError('InboxCreateError')<{
	message: string;
}> {}

const failure = (message: string) => (): InboxCreateError => new InboxCreateError({ message });

const createInbox = (app: App, path: string): Effect.Effect<void, InboxCreateError> => {
	const folder = parentFolderPath(path);
	return Effect.tryPromise({
		catch: failure(`Could not create the inbox folder ${folder}.`),
		try: () => ensureFolder(app, folder, 'inbox'),
	}).pipe(
		// The vault root always exists.
		Effect.when(() => folder !== ''),
		Effect.zipRight(
			Effect.tryPromise({
				catch: failure(`Could not create ${path}.`),
				try: () => app.vault.create(path, INBOX_MARKDOWN),
			}),
		),
		Effect.asVoid,
	);
};

/**
 * Creates the inbox note at the root of the first project folder when nothing
 * occupies that path. An existing file there is never touched.
 */
const ensureInbox = (
	app: App,
	projectFolders: readonly string[],
): Effect.Effect<void, InboxCreateError> =>
	Option.match(inboxPath(projectFolders), {
		onNone: () => Effect.void,
		onSome: (path) =>
			Option.match(Option.fromNullable(app.vault.getAbstractFileByPath(path)), {
				onNone: () => createInbox(app, path),
				onSome: () => Effect.void,
			}),
	});

export { ensureInbox };
