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

/**
 * Creates the inbox note at the root of the first project folder when nothing
 * occupies that path. An existing note is never touched.
 */
const ensureInbox = (
	app: App,
	projectFolders: readonly string[],
): Effect.Effect<void, InboxCreateError> =>
	Option.match(inboxPath(projectFolders), {
		onNone: () => Effect.void,
		onSome: (path) =>
			Effect.gen(function* createInbox() {
				if (app.vault.getAbstractFileByPath(path)) {
					return;
				}
				const folder = parentFolderPath(path);
				if (folder !== '') {
					yield* Effect.tryPromise({
						catch: failure(`Could not create the inbox folder ${folder}.`),
						try: () => ensureFolder(app, folder, 'inbox'),
					});
				}
				yield* Effect.tryPromise({
					catch: failure(`Could not create ${path}.`),
					try: () => app.vault.create(path, INBOX_MARKDOWN),
				});
			}),
	});

export { ensureInbox };
