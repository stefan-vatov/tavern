/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { taskSelectionKey, type ProjectBoardTask } from './project-library';
import { indentWidth } from './project-note';

/** A row in a flat list, with the selection keys of its source ancestors. */
type NestingRow = { ancestorKeys: ReadonlySet<string>; key: string };

const sectionKey = (task: ProjectBoardTask): string =>
	JSON.stringify([task.projectPath, task.sectionName]);

const tasksBySection = (tasks: readonly ProjectBoardTask[]): ProjectBoardTask[][] => {
	const sections = new Map<string, ProjectBoardTask[]>();
	for (const task of tasks) {
		sections.set(sectionKey(task), [...(sections.get(sectionKey(task)) ?? []), task]);
	}
	return [...sections.values()];
};

/** Walks one section in line order, keeping the chain of open parents by indentation. */
const sectionAncestors = (section: readonly ProjectBoardTask[]): [string, ProjectBoardTask[]][] => {
	const path: ProjectBoardTask[] = [];
	return [...section]
		.sort((left, right) => left.lineIndex - right.lineIndex)
		.map((task) => {
			const width = indentWidth(task.indent);
			while (path.length > 0 && indentWidth(path.at(-1)!.indent) >= width) {
				path.pop();
			}
			const entry: [string, ProjectBoardTask[]] = [taskSelectionKey(task), [...path]];
			path.push(task);
			return entry;
		});
};

/** Each task's source ancestors, outermost first, read from the indentation of its section. */
const taskAncestors = (tasks: readonly ProjectBoardTask[]): Map<string, ProjectBoardTask[]> =>
	new Map(tasksBySection(tasks).flatMap(sectionAncestors));

/**
 * Depths for a flat list that nest a row only under a source ancestor shown directly above it,
 * so a sorted or filtered list never implies a hierarchy that is not there.
 */
const relativeTaskDepths = (rows: readonly NestingRow[]): number[] => {
	const shown: string[] = [];
	return rows.map((row) => {
		while (shown.length > 0 && !row.ancestorKeys.has(shown.at(-1)!)) {
			shown.pop();
		}
		const depth = shown.length;
		shown.push(row.key);
		return depth;
	});
};

/** A subtitle that names the source parent when the row is not shown under it. */
const taskBreadcrumb = (base: string, parent: Option.Option<string>): string =>
	Option.match(parent, {
		onNone: () => base,
		onSome: (text) => `${base} › ${text}`,
	});

export { relativeTaskDepths, taskAncestors, taskBreadcrumb };
