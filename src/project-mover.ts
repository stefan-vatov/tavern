/* eslint-disable eslint/new-cap, import/prefer-default-export */
import { Data, Effect } from 'effect';
import { normalizePath, type App } from 'obsidian';

class ProjectMoveError extends Data.TaggedError('ProjectMoveError')<{
	message: string;
}> {}

/**
 * Moves a project note into a folder through Obsidian's file manager, so links
 * to it follow the user's link-update settings. Resolves with the new path.
 */
const moveProjectToFolder = (
	app: App,
	sourcePath: string,
	folder: string,
): Effect.Effect<string, ProjectMoveError> =>
	Effect.gen(function* moveProject() {
		const file = app.vault.getFileByPath(sourcePath);
		if (!file) {
			return yield* new ProjectMoveError({ message: 'The project note no longer exists.' });
		}
		const targetPath = normalizePath(`${folder}/${file.name}`);
		if (targetPath === file.path) {
			return targetPath;
		}
		if (app.vault.getAbstractFileByPath(targetPath)) {
			return yield* new ProjectMoveError({
				message: `${folder} already has a note named ${file.name}.`,
			});
		}
		yield* Effect.tryPromise({
			catch: () => new ProjectMoveError({ message: 'Obsidian could not move the note.' }),
			try: () => app.fileManager.renameFile(file, targetPath),
		});
		return targetPath;
	});

export { moveProjectToFolder };
