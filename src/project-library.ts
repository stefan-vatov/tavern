/* eslint-disable eslint/func-style, eslint/no-magic-numbers, eslint/no-ternary */
import { Effect, Option } from 'effect';
import { inboxPath, isInboxNote } from './inbox';
import { isFocusedValue } from './project-focus';
import { indentWidth, parseProjectNote, type ProjectNote, type ProjectTask } from './project-note';

type ProjectSourceFile = {
	markdown: string;
	path: string;
};

type ProjectLibraryInput = {
	files: ProjectSourceFile[];
	folders: string[];
};

type ProjectLibrary = {
	/** The inbox note at the root of the first project folder, when it exists and parses. */
	inbox?: ProjectSummary;
	projects: ProjectSummary[];
};

type ProjectSummary = {
	category: string | undefined;
	focused: boolean;
	folderName: string;
	folderPath: string;
	note: ProjectNote;
	path: string;
	status: string | undefined;
	title: string;
};

type ProjectBoardTask = ProjectTask & {
	projectPath: string;
	projectTitle: string;
};

const parseProjectSource = (file: ProjectSourceFile): Effect.Effect<ProjectSummary | undefined> =>
	parseProjectNote(file.markdown).pipe(
		Effect.map((note) => projectSummary(file.path, note)),
		/* eslint-disable eslint/no-console, promise/prefer-await-to-callbacks */
		/* c8 ignore next -- degradation log for parse errors on individual project notes */
		Effect.catchAll((error) => {
			console.warn(`Tavern: failed to parse project note at ${file.path}:`, error);
			return Effect.succeed(undefined);
		}),
		/* eslint-enable eslint/no-console, promise/prefer-await-to-callbacks */
	);

const sortedProjects = (projects: (ProjectSummary | undefined)[]): ProjectSummary[] =>
	projects
		.filter((project): project is ProjectSummary => project !== undefined)
		.filter((project) => !isInboxNote(project.note))
		.sort((left, right) => left.title.localeCompare(right.title));

/** Inbox notes never count as projects; only the one at the inbox path is the inbox. */
const findInbox = (
	summaries: (ProjectSummary | undefined)[],
	folders: string[],
): ProjectSummary | undefined =>
	Option.match(inboxPath(folders), {
		onNone: () => undefined,
		onSome: (path) =>
			summaries.find(
				(summary) =>
					summary !== undefined &&
					isInboxNote(summary.note) &&
					normalizePath(summary.path) === path,
			),
	});

const buildProjectLibrary = (input: ProjectLibraryInput): Effect.Effect<ProjectLibrary, never> =>
	Effect.forEach(
		input.files.filter((file) => isInsideAnyFolder(file.path, input.folders)),
		parseProjectSource,
	).pipe(Effect.map((summaries) => libraryOf(summaries, input.folders)));

const libraryOf = (
	summaries: (ProjectSummary | undefined)[],
	folders: string[],
): ProjectLibrary => {
	const inbox = findInbox(summaries, folders);
	const projects = sortedProjects(summaries);
	return inbox ? { inbox, projects } : { projects };
};

const createProjectLibraryBuilder = (): typeof buildProjectLibrary => {
	let cache = new Map<string, { markdown: string; project: ProjectSummary }>();
	let library: ProjectLibrary | undefined = undefined;

	return (input) =>
		Effect.suspend(() => {
			const nextCache = new Map<string, { markdown: string; project: ProjectSummary }>();
			return Effect.forEach(
				input.files.filter((file) => isInsideAnyFolder(file.path, input.folders)),
				(file) => {
					const previous = cache.get(file.path);
					const project =
						previous?.markdown === file.markdown
							? Effect.succeed(previous.project)
							: parseProjectSource(file);
					return project.pipe(
						Effect.tap((summary) => {
							if (summary) {
								nextCache.set(file.path, { markdown: file.markdown, project: summary });
							}
						}),
					);
				},
			).pipe(
				Effect.map((summaries) => {
					cache = nextCache;
					const next = libraryOf(summaries, input.folders);
					if (
						!library ||
						next.inbox !== library.inbox ||
						next.projects.length !== library.projects.length ||
						next.projects.some((project, index) => project !== library?.projects[index])
					) {
						library = next;
					}
					return library;
				}),
			);
		});
};

const filterProjects = (library: ProjectLibrary, query: string): ProjectSummary[] => {
	const normalizedQuery = normalizeSearch(query);

	if (normalizedQuery === '') {
		return library.projects;
	}

	return library.projects
		.map((project) => ({
			project,
			score: projectSearchScore(project, normalizedQuery),
		}))
		.filter((result) => result.score > 0)
		.sort(
			(left, right) =>
				right.score - left.score || left.project.title.localeCompare(right.project.title),
		)
		.map((result) => result.project);
};

const filterTasks = <Task extends ProjectBoardTask | ProjectTask>(
	tasks: Task[],
	query: string,
): Task[] => {
	const normalizedQuery = normalizeSearch(query);

	if (normalizedQuery === '') {
		return tasks;
	}

	return tasks
		.map((task) => ({
			score: taskSearchScore(task, normalizedQuery),
			task,
		}))
		.filter((result) => result.score > 0)
		.sort(
			(left, right) => right.score - left.score || left.task.text.localeCompare(right.task.text),
		)
		.map((result) => result.task);
};

const projectTasks = (library: ProjectLibrary): ProjectBoardTask[] =>
	library.projects.flatMap((project) =>
		project.note.sections.flatMap((section) =>
			section.tasks.map((task) => ({
				...task,
				projectPath: project.path,
				projectTitle: project.title,
			})),
		),
	);

/** Notes whose tasks the board can act on: the inbox first, then every project. */
const taskNotes = (library: ProjectLibrary): ProjectSummary[] =>
	library.inbox ? [library.inbox, ...library.projects] : library.projects;

const noteOpenTaskCount = (summary: ProjectSummary | undefined): number =>
	(summary?.note.sections ?? []).reduce(
		(count, section) => count + section.tasks.filter((task) => !task.checked).length,
		0,
	);

const inboxTaskBySelectionKey = (
	library: ProjectLibrary,
	key: string,
): Option.Option<ProjectBoardTask> =>
	Option.fromNullable(
		projectTasks({ projects: library.inbox ? [library.inbox] : [] }).find(
			(task) => taskSelectionKey(task) === key,
		),
	);

const isInboxPath = (library: ProjectLibrary, path: string): boolean =>
	library.inbox !== undefined && library.inbox.path === path;

const selectedProjectTasks = (
	library: ProjectLibrary,
	selectedTaskKeys: string[],
): ProjectBoardTask[] => {
	const tasks = projectTasks(library);
	const tasksByKey = new Map(tasks.map((task) => [taskSelectionKey(task), task] as const));
	const trees = selectedTaskKeys.map((key) => {
		const task = tasksByKey.get(key);
		if (!task) {
			return [key];
		}

		return taskTreeKeys(tasks, task);
	});
	// A selected task inside another selected tree shows in that tree's block, not on its own.
	const nested = new Set(trees.flatMap((tree) => tree.slice(1)));
	const expandedTaskKeys = trees.filter(([key]) => !nested.has(key ?? '')).flat();

	return [...new Set(expandedTaskKeys)]
		.map((key) => tasksByKey.get(key))
		.filter((task): task is ProjectBoardTask => task !== undefined);
};

/** The key that names a task across notes: its note's path and its id there. */
const selectionKey = (projectPath: string, id: string): string => `${projectPath}::${id}`;

const taskSelectionKey = (task: ProjectBoardTask | undefined): string => {
	if (!task) {
		return '';
	}

	return selectionKey(task.projectPath, task.id);
};

const taskTreeKeys = (tasks: ProjectBoardTask[], task: ProjectBoardTask): string[] => {
	const projectTasksInSection = sortedSectionTasks(tasks, task);
	const taskIndex = projectTasksInSection.findIndex((candidate) => candidate.id === task.id);
	/* c8 ignore next -- task not found in its section list (defensive; normal tasks from lib always find); listed branch */
	if (taskIndex < 0) {
		return [taskSelectionKey(task)];
	}

	return taskTreeKeysFromIndex(projectTasksInSection, taskIndex, task);
};

const sortedSectionTasks = (
	tasks: ProjectBoardTask[],
	task: ProjectBoardTask,
): ProjectBoardTask[] =>
	tasks
		.filter(
			(candidate) =>
				candidate.projectPath === task.projectPath && candidate.sectionName === task.sectionName,
		)
		.sort((left, right) => left.lineIndex - right.lineIndex);

const taskTreeKeysFromIndex = (
	projectTasksInSection: ProjectBoardTask[],
	taskIndex: number,
	task: ProjectBoardTask,
): string[] => {
	const keys = [taskSelectionKey(task)];
	const baseIndent = indentWidth(task.indent);
	for (const candidate of projectTasksInSection.slice(taskIndex + 1)) {
		if (indentWidth(candidate.indent) <= baseIndent) {
			break;
		}
		keys.push(taskSelectionKey(candidate));
	}

	return keys;
};

const projectSummary = (path: string, note: ProjectNote): ProjectSummary => ({
	category: note.frontmatter.Category,
	focused: isFocusedValue(note.frontmatter.focused),
	folderName: projectFolderName(path),
	folderPath: parentFolderPath(path),
	note,
	path,
	status: note.frontmatter.Status,
	title: note.frontmatter.Title ?? note.title,
});

const projectFolderName = (path: string): string => {
	const parts = normalizePath(path).split('/');
	return parts.length > 2 ? folderTitle(parentFolderPath(path)) : 'Projects';
};

/** Readable label for a folder: its last segment without ordering prefixes or separators. */
const folderTitle = (folderPath: string): string => {
	const normalizedFolder = (normalizePath(folderPath).split('/').at(-1) ?? '')
		.replace(/^\d+[_ -]+/, '')
		.replace(/[_-]+/g, ' ')
		.trim();

	return normalizedFolder.length > 0 ? normalizedFolder : 'Projects';
};

const parentFolderPath = (path: string): string =>
	normalizePath(path).split('/').slice(0, -1).join('/');

const isInsideAnyFolder = (path: string, folders: string[]): boolean => {
	const normalizedPath = normalizePath(path);
	return folders.some((folder) => {
		const normalizedFolder = normalizePath(folder);
		return normalizedPath === normalizedFolder || normalizedPath.startsWith(`${normalizedFolder}/`);
	});
};

const projectSearchScore = (project: ProjectSummary, normalizedQuery: string): number => {
	const titleScore = fuzzyScore(project.title, normalizedQuery) * 3;
	const metadataScore = Math.max(
		fuzzyScore(project.status ?? '', normalizedQuery),
		fuzzyScore(project.category ?? '', normalizedQuery),
	);
	const taskScore = Math.max(
		0,
		...project.note.sections.flatMap((section) =>
			section.tasks.map((task) => fuzzyScore(task.text, normalizedQuery)),
		),
	);

	return titleScore + metadataScore + taskScore;
};

const taskSearchScore = (task: ProjectBoardTask | ProjectTask, normalizedQuery: string): number => {
	const textScore = fuzzyScore(task.text, normalizedQuery) * 3;
	const sectionScore = fuzzyScore(task.sectionName, normalizedQuery);
	let projectScore = 0;
	if ('projectTitle' in task) {
		projectScore = Math.max(
			fuzzyScore(task.projectTitle, normalizedQuery),
			fuzzyScore(task.projectPath, normalizedQuery),
		);
	}

	return textScore + sectionScore + projectScore;
};

const fuzzyScore = (value: string, normalizedQuery: string): number => {
	const normalizedValue = normalizeSearch(value);
	const directScore = directMatchScore(normalizedValue, normalizedQuery);
	if (directScore > 0) {
		return directScore;
	}

	const acronymScore = wordAcronymScore(normalizedValue, normalizedQuery);
	if (acronymScore > 0) {
		return acronymScore;
	}

	return 0;
};

const directMatchScore = (normalizedValue: string, normalizedQuery: string): number => {
	if (normalizedValue.includes(normalizedQuery)) {
		return normalizedQuery.length + 20;
	}

	return 0;
};

const wordAcronymScore = (normalizedValue: string, normalizedQuery: string): number => {
	const acronym = normalizedValue
		.split(' ')
		.map((word) => word[0] ?? '')
		.join('');
	if (acronym.includes(normalizedQuery)) {
		return normalizedQuery.length + 15;
	}

	return 0;
};

const normalizePath = (path: string): string =>
	path
		.trim()
		.replace(/\\/g, '/')
		.replace(/^\/+|\/+$/g, '');

const normalizeSearch = (value: string): string =>
	value
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

// indentWidth de-duped: now imported from project-note (single source; identical impl)

export {
	buildProjectLibrary,
	createProjectLibraryBuilder,
	filterProjects,
	filterTasks,
	folderTitle,
	inboxTaskBySelectionKey,
	isInboxPath,
	isInsideAnyFolder,
	noteOpenTaskCount,
	parentFolderPath,
	projectTasks,
	selectedProjectTasks,
	taskNotes,
	selectionKey,
	taskSelectionKey,
	taskTreeKeys,
};
export type {
	ProjectBoardTask,
	ProjectLibrary,
	ProjectLibraryInput,
	ProjectSourceFile,
	ProjectSummary,
};
