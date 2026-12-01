/* eslint-disable eslint/max-statements, import/prefer-default-export */
import { TFile, normalizePath, type App } from 'obsidian';
import { ensureFolder, getTemplate, getTemplater } from './daily-note-creator';

const SUBJECT = 'Project';
const NEW_PROJECT_TITLE = 'Untitled';

/**
 * Creates a project note from the user's Templater template. The note starts
 * as "Untitled" in the first project folder; the template asks for the name
 * and places the note, exactly as when it is run from Obsidian.
 */
const createProjectFromTemplate = async (
	app: App,
	templatePath: string,
	projectFolder: string,
): Promise<string> => {
	const templater = getTemplater(app, SUBJECT);
	const template = getTemplate(app, templatePath, SUBJECT);
	const folder = await ensureFolder(app, normalizePath(projectFolder), 'project');
	const created = await templater.create_new_note_from_template(
		template,
		folder,
		NEW_PROJECT_TITLE,
		false,
	);
	if (!(created instanceof TFile)) {
		throw new Error('Templater did not create the project note.');
	}
	return created.path;
};

export { createProjectFromTemplate };
