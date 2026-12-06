/* eslint-disable eslint/func-style */
import {
	filterProjects,
	projectTasks,
	selectedProjectTasks,
	type ProjectBoardTask,
	type ProjectLibrary,
	type ProjectSummary,
} from './project-library';

const EMPTY_LENGTH = 0;
const FIRST_PROJECT_INDEX = 0;

type ProjectBoardModelInput = {
	boardTaskKeys: string[];
	library: ProjectLibrary;
	query: string;
	selectedPath: string;
};

type ProjectBoardModel = {
	doneTaskCount: number;
	focusTasks: ProjectBoardTask[];
	openTaskCount: number;
	selectedProject: ProjectSummary | undefined;
	visibleProjects: ProjectSummary[];
};

const createProjectBoardModel = (input: ProjectBoardModelInput): ProjectBoardModel => {
	const tasks = projectTasks(input.library);
	return {
		doneTaskCount: tasks.filter((task) => task.checked).length,
		focusTasks: selectedProjectTasks(input.library, input.boardTaskKeys).filter(
			(task) => !task.checked,
		),
		openTaskCount: tasks.filter((task) => !task.checked).length,
		selectedProject: selectedProject(input.library, input.selectedPath),
		visibleProjects: filterProjects(input.library, input.query),
	};
};

const selectedProject = (
	library: ProjectLibrary,
	selectedPath: string,
): ProjectSummary | undefined =>
	library.projects.find((project) => project.path === selectedPath) ??
	library.projects[FIRST_PROJECT_INDEX];

/**
 * Queues a task's whole tree as one block. Members of the tree that are already queued join the
 * block, which takes the place of the earliest of them, or goes last when none is queued yet.
 */
const queueTaskTree = (boardTaskKeys: string[], treeKeys: readonly string[]): string[] => {
	const tree = [...new Set(treeKeys)].filter((key) => key.length > EMPTY_LENGTH);
	const inTree = (key: string): boolean => tree.includes(key);
	const firstQueued = boardTaskKeys.findIndex(inTree);
	const rest = boardTaskKeys.filter((key) => !inTree(key));
	if (firstQueued < EMPTY_LENGTH) {
		return [...rest, ...tree];
	}
	// Every key before the earliest tree member stays, so the block starts where that member was.
	return [...rest.slice(EMPTY_LENGTH, firstQueued), ...tree, ...rest.slice(firstQueued)];
};

/**
 * Places a task's tree as one block right before the first queued key of `beforeKeys`, or last
 * when none of them is queued. Parts of the tree that were queued elsewhere move with it.
 */
const placeTaskTree = (
	boardTaskKeys: string[],
	treeKeys: readonly string[],
	beforeKeys: readonly string[],
): string[] => {
	const tree = [...new Set(treeKeys)].filter((key) => key.length > EMPTY_LENGTH);
	const rest = boardTaskKeys.filter((key) => !tree.includes(key));
	const index = rest.findIndex((key) => beforeKeys.includes(key));
	if (index < EMPTY_LENGTH) {
		return [...rest, ...tree];
	}
	return [...rest.slice(EMPTY_LENGTH, index), ...tree, ...rest.slice(index)];
};

/**
 * Toggles a task's tree in the focus queue by the task's own state: a queued task takes its whole
 * tree out; otherwise the whole tree goes in as one block, absorbing any part already queued.
 */
const toggleTaskTree = (
	boardTaskKeys: string[],
	key: string,
	treeKeys: readonly string[],
): string[] => {
	if (boardTaskKeys.includes(key)) {
		return boardTaskKeys.filter((boardKey) => !treeKeys.includes(boardKey));
	}

	return queueTaskTree(boardTaskKeys, treeKeys);
};

export { createProjectBoardModel, placeTaskTree, queueTaskTree, toggleTaskTree };
