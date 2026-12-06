import { indentWidth, type ProjectTaskDropPlacement } from './project-note';

const NEST_TASK_OFFSET = 63;
const BEFORE_EDGE_RATIO = 0.33;
const AFTER_EDGE_RATIO = 0.67;
const ROOT_DEPTH = 0;
const SPACES_PER_LEVEL = 2;

/** How a list draws nesting: pixels per level and the deepest level that still indents. */
type TaskIndent = { maxDepth: number; step: number };

/** Project rows indent 20 px per level for five levels; deeper rows stop moving right. */
const PROJECT_INDENT: TaskIndent = { maxDepth: 5, step: 20 };

const taskNestingDepth = (indent: string): number => indentWidth(indent) / SPACES_PER_LEVEL;

const taskDropPlacement = (
	target: HTMLElement,
	event: DragEvent,
	indent = PROJECT_INDENT,
): ProjectTaskDropPlacement => {
	const rect = target.getBoundingClientRect();
	const relativeY = event.clientY - rect.top;
	if (relativeY <= rect.height * BEFORE_EDGE_RATIO) {
		return 'before';
	}
	if (relativeY >= rect.height * AFTER_EDGE_RATIO) {
		return 'after';
	}
	const nestOffset =
		NEST_TASK_OFFSET +
		Math.min(
			Number(target.style.getPropertyValue('--tavern-task-depth')) || ROOT_DEPTH,
			indent.maxDepth,
		) *
			indent.step;
	if (event.clientX - rect.left >= nestOffset) {
		return 'child';
	}
	return 'after';
};

export { PROJECT_INDENT, taskDropPlacement, taskNestingDepth };
export type { TaskIndent };
