import { Option } from 'effect';
import {
	folderTitle,
	isInsideAnyFolder,
	parentFolderPath,
	type ProjectSummary,
} from './project-library';

type SidebarProjectSection = {
	folderPaths: string[];
	projects: ProjectSummary[];
	title: string;
};

const KEY_SEPARATOR = '::';
const FIRST_INDEX = 0;

const addToGroup = <Value>(groups: Map<string, Value[]>, key: string, value: Value): void => {
	groups.set(key, [...(groups.get(key) ?? []), value]);
};

/**
 * Folders that can receive a project: those holding projects, plus their
 * sibling folders inside the configured project folders, so an empty `Done`
 * beside `Active` and `Backlog` is still a destination.
 */
const projectDestinationFolders = (
	projects: ProjectSummary[],
	vaultFolders: string[],
	projectFolders: string[],
): string[] => {
	const holding = new Set(projects.map((project) => project.folderPath));
	const parents = new Set([...holding].map(parentFolderPath));
	const siblings = vaultFolders.filter(
		(folder) => parents.has(parentFolderPath(folder)) && isInsideAnyFolder(folder, projectFolders),
	);

	return [...new Set([...holding, ...siblings])];
};

/** Groups projects into sidebar sections by folder label, keeping every folder each label covers. */
const sidebarProjectSections = (
	projects: ProjectSummary[],
	vaultFolders: string[],
	projectFolders: string[],
): SidebarProjectSection[] => {
	const folderPathsByTitle = new Map<string, string[]>();
	for (const folder of projectDestinationFolders(projects, vaultFolders, projectFolders).sort()) {
		addToGroup(folderPathsByTitle, folderTitle(folder), folder);
	}
	const projectsByTitle = new Map<string, ProjectSummary[]>();
	for (const project of projects) {
		addToGroup(projectsByTitle, project.folderName, project);
	}
	const titles = new Set([...folderPathsByTitle.keys(), ...projectsByTitle.keys()]);

	return [...titles]
		.sort((left, right) => left.localeCompare(right))
		.map((title) => ({
			folderPaths: folderPathsByTitle.get(title) ?? [],
			projects: projectsByTitle.get(title) ?? [],
			title,
		}));
};

/**
 * The folder a project dropped on a section moves into: none when it already
 * lives in one of the section's folders; otherwise the section folder beside
 * its current folder, falling back to the section's first folder.
 */
const projectMoveFolder = (sourcePath: string, sectionFolders: string[]): Option.Option<string> => {
	const sourceFolder = parentFolderPath(sourcePath);
	if (sectionFolders.includes(sourceFolder)) {
		return Option.none();
	}
	const sourceParent = parentFolderPath(sourceFolder);

	return Option.orElse(
		Option.fromNullable(sectionFolders.find((folder) => parentFolderPath(folder) === sourceParent)),
		() => Option.fromNullable(sectionFolders.at(FIRST_INDEX)),
	);
};

/** Points queue keys for tasks in a moved project note at its new path. */
const remapProjectTaskKeys = (keys: string[], oldPath: string, newPath: string): string[] =>
	keys.map((key) => {
		if (key.startsWith(`${oldPath}${KEY_SEPARATOR}`)) {
			return `${newPath}${key.slice(oldPath.length)}`;
		}
		return key;
	});

export { projectMoveFolder, remapProjectTaskKeys, sidebarProjectSections };
export type { SidebarProjectSection };
