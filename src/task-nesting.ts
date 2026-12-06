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

/**
 * The outermost queued ancestor of a task, whose queued tree includes it: such a task is in the
 * focus queue and leaves it only with that ancestor's tree.
 */
const queuedAncestor = (
	ancestors: readonly ProjectBoardTask[],
	queuedKeys: readonly string[],
): Option.Option<ProjectBoardTask> =>
	Option.fromNullable(
		ancestors.find((ancestor) => queuedKeys.includes(taskSelectionKey(ancestor))),
	);

/** A subtitle that names the source parent when the row is not shown under it. */
const taskBreadcrumb = (base: string, parent: Option.Option<string>): string =>
	Option.match(parent, {
		onNone: () => base,
		onSome: (text) => `${base} › ${text}`,
	});

/** A focus-queue row as shown: its selection key and its depth in the queue's nesting. */
type QueueRow = { depth: number; key: string };

/**
 * The focus-queue reorder (move `source` before `target`) that moves a top-level row one place
 * up or down among the top-level rows. Nested rows follow their note order, and the first or last
 * top-level row has nowhere to go, so neither moves.
 */
const queueMove = (
	rows: readonly QueueRow[],
	key: string,
	direction: 'down' | 'up',
): Option.Option<{ source: string; target: string }> => {
	const topLevel = rows.filter((row) => row.depth === 0).map((row) => row.key);
	const index = topLevel.indexOf(key);
	if (index < 0) {
		return Option.none();
	}
	if (direction === 'up') {
		return Option.map(Option.fromNullable(topLevel[index - 1]), (target) => ({
			source: key,
			target,
		}));
	}
	return Option.map(Option.fromNullable(topLevel[index + 1]), (source) => ({
		source,
		target: key,
	}));
};

/** A run of focus-queue rows by index, from `start` up to but not including `end`. */
type QueueBlock = { end: number; start: number };

/** Where a drop over a focus-queue row lands, and the rows the dropped tree will precede. */
type QueueDrop = {
	/** The top-level block that holds the hovered row. */
	block: QueueBlock;
	/** The block the tree is placed before; empty (start = end) when it goes last. */
	before: QueueBlock;
	placement: 'after' | 'before';
};

const blockAt = (depths: readonly number[], index: number): QueueBlock => {
	let start = index;
	while (start > 0 && (depths[start] ?? 0) > 0) {
		start -= 1;
	}
	let end = index + 1;
	while (end < depths.length && (depths[end] ?? 0) > 0) {
		end += 1;
	}
	return { end, start };
};

/**
 * A drop over a focus-queue row: only top-level rows move, carrying their queued tree, so a drop
 * lands before or after the top-level block that holds the hovered row. The upper half of a
 * top-level row means before its block; anywhere else in the block means after it.
 */
const queueDropTarget = (
	depths: readonly number[],
	hovered: number,
	upperHalf: boolean,
): Option.Option<QueueDrop> => {
	if (hovered < 0 || hovered >= depths.length) {
		return Option.none();
	}
	const block = blockAt(depths, hovered);
	if (depths[hovered] === 0 && upperHalf) {
		return Option.some({ before: block, block, placement: 'before' });
	}
	const before = Option.match(
		Option.liftPredicate(block.end, (end) => end < depths.length),
		{
			onNone: () => ({ end: block.end, start: block.end }),
			onSome: (next) => blockAt(depths, next),
		},
	);
	return Option.some({ before, block, placement: 'after' });
};

/**
 * Whether a task has a sibling to move past in `direction`: the nearest task that way at the same
 * indentation in the same note section, reached before any shallower task (its parent's boundary).
 * Deeper tasks in between belong to a sibling's tree and are skipped.
 */
const hasSiblingToward = (
	tasks: readonly ProjectBoardTask[],
	task: ProjectBoardTask,
	direction: 'down' | 'up',
): boolean => {
	const section = tasks
		.filter((candidate) => sectionKey(candidate) === sectionKey(task))
		.sort((left, right) => left.lineIndex - right.lineIndex);
	const index = section.findIndex((candidate) => candidate.id === task.id);
	if (index < 0) {
		return false;
	}
	const width = indentWidth(task.indent);
	let toward = section.slice(index + 1);
	if (direction === 'up') {
		toward = section.slice(0, index).reverse();
	}
	const boundary = toward.find((candidate) => indentWidth(candidate.indent) <= width);
	return boundary !== undefined && indentWidth(boundary.indent) === width;
};

export {
	hasSiblingToward,
	queueDropTarget,
	queuedAncestor,
	queueMove,
	relativeTaskDepths,
	taskAncestors,
	taskBreadcrumb,
};
export type { QueueBlock, QueueDrop };
