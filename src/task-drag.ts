import { Option } from 'effect';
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

const isTaskRow = (element: Element | null | undefined): element is HTMLElement =>
	element?.hasClass('tavern-project-task') === true ||
	element?.hasClass('tavern-focus-task') === true;

/** The last row of a task's visible tree: the row itself, or its deepest trailing descendant. */
const taskSubtreeEnd = (row: HTMLElement, depth: number): HTMLElement => {
	let end = row;
	let next = row.nextElementSibling;
	while (isTaskRow(next) && Number(next.style.getPropertyValue('--tavern-task-depth')) > depth) {
		end = next;
		next = next.nextElementSibling;
	}
	return end;
};

const DROP_PLACEMENTS: readonly ProjectTaskDropPlacement[] = ['before', 'after', 'child'];
const DROP_DEPTH = '--tavern-drop-depth';
const DRAG_CUES = ['is-drop-target', 'is-drag-image', 'is-dragging-task', 'is-receiving-task'];

/** Removes a row's drop line. */
const clearTaskDropLine = (row: HTMLElement): void => {
	for (const placement of DROP_PLACEMENTS) {
		row.removeClass(`is-drop-${placement}`);
	}
	row.style.removeProperty(DROP_DEPTH);
};

/**
 * Draws the drop line where the task will land and returns the row that draws it. "After" lands
 * below the target's whole visible tree, so its line sits under the tree's last row at the
 * target's depth.
 */
const showTaskDropLine = (
	target: HTMLElement,
	placement: ProjectTaskDropPlacement,
): HTMLElement => {
	let row = target;
	if (placement === 'after') {
		const depth = Number(target.style.getPropertyValue('--tavern-task-depth')) || ROOT_DEPTH;
		row = taskSubtreeEnd(target, depth);
		row.style.setProperty(DROP_DEPTH, String(depth));
	}
	row.addClass(`is-drop-${placement}`);
	return row;
};

/** Clears every drop line, drop highlight and dragged-row mark inside a root. */
const clearDropCues = (root: HTMLElement): void => {
	for (const placement of DROP_PLACEMENTS) {
		for (const row of Array.from(root.querySelectorAll<HTMLElement>(`.is-drop-${placement}`))) {
			clearTaskDropLine(row);
		}
	}
	for (const cue of DRAG_CUES) {
		for (const element of Array.from(root.querySelectorAll<HTMLElement>(`.${cue}`))) {
			element.removeClass(cue);
		}
	}
};

/**
 * Starts dragging a task row: the whole row, drawn as a card, becomes the drag image under the
 * pointer. Once the browser has taken the image, the row turns into a dashed slot; outside a
 * window that happens at once.
 */
const startRowDrag = (row: HTMLElement, event: DragEvent): void => {
	const rect = row.getBoundingClientRect();
	row.addClass('is-drag-image');
	event.dataTransfer?.setDragImage(row, event.clientX - rect.left, event.clientY - rect.top);
	const showSlot = () => {
		// A drag that already ended keeps the row as it is.
		if (row.hasClass('is-drag-image')) {
			row.removeClass('is-drag-image');
			row.addClass('is-dragging-task');
		}
	};
	Option.match(Option.fromNullable(row.ownerDocument.defaultView), {
		onNone: showSlot,
		onSome: (view) => {
			view.requestAnimationFrame(showSlot);
		},
	});
};

/** Ends a task row drag, restoring the row. */
const endRowDrag = (row: HTMLElement): void => {
	row.removeClass('is-drag-image');
	row.removeClass('is-dragging-task');
};

export {
	clearDropCues,
	endRowDrag,
	startRowDrag,
	clearTaskDropLine,
	PROJECT_INDENT,
	showTaskDropLine,
	taskDropPlacement,
	taskNestingDepth,
	taskSubtreeEnd,
};
export type { TaskIndent };
