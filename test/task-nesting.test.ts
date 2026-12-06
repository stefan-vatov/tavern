/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { taskSelectionKey, type ProjectBoardTask } from '../src/project-library';
import {
	hasSiblingToward,
	queueDropTarget,
	queuedAncestor,
	queueMove,
	relativeTaskDepths,
	taskAncestors,
	taskBreadcrumb,
} from '../src/task-nesting';

const task = (
	text: string,
	lineIndex: number,
	{ indent = '', section = 'Backlog', projectPath = 'Projects/Studio.md' } = {},
): ProjectBoardTask => ({
	checked: false,
	id: `${section}-${lineIndex}`,
	indent,
	lineIndex,
	projectPath,
	projectTitle: projectPath,
	sectionName: section,
	text,
});

const studio = [
	task('Acoustic panels', 0),
	task('Order six panels', 1, { indent: '  ' }),
	task('Mount them', 2, { indent: '    ' }),
	task('Measure the walls', 3, { indent: '  ' }),
	task('Call the plumber', 4),
	task('Find the shutoff valve', 5, { indent: '\t' }),
];
const [panels, order, mount, measure, plumber, valve] = studio as [
	ProjectBoardTask,
	ProjectBoardTask,
	ProjectBoardTask,
	ProjectBoardTask,
	ProjectBoardTask,
	ProjectBoardTask,
];
const blogging = task('Post about restic', 0, { projectPath: 'Projects/Blogging.md' });
const otherSection = task('Sketch logo', 0, { indent: '  ', section: 'Next' });

const ancestorTexts = (ancestors: Map<string, ProjectBoardTask[]>, of: ProjectBoardTask) =>
	ancestors.get(taskSelectionKey(of))?.map((ancestor) => ancestor.text);

describe('task nesting', () => {
	it('reads source ancestors from indentation within each section, outermost first', () => {
		const ancestors = taskAncestors([...studio].reverse().concat(blogging, otherSection));
		expect(ancestorTexts(ancestors, panels)).toEqual([]);
		expect(ancestorTexts(ancestors, order)).toEqual(['Acoustic panels']);
		expect(ancestorTexts(ancestors, mount)).toEqual(['Acoustic panels', 'Order six panels']);
		expect(ancestorTexts(ancestors, measure)).toEqual(['Acoustic panels']);
		expect(ancestorTexts(ancestors, plumber)).toEqual([]);
		expect(ancestorTexts(ancestors, valve)).toEqual(['Call the plumber']);
		expect(ancestorTexts(ancestors, blogging)).toEqual([]);
		expect(ancestorTexts(ancestors, otherSection)).toEqual([]);
	});

	it('nests rows only under a source ancestor shown above them', () => {
		const ancestors = taskAncestors([...studio, blogging]);
		const rows = (tasks: ProjectBoardTask[]) =>
			tasks.map((candidate) => ({
				ancestorKeys: new Set(
					(ancestors.get(taskSelectionKey(candidate)) ?? []).map(taskSelectionKey),
				),
				key: taskSelectionKey(candidate),
			}));
		expect(relativeTaskDepths(rows([panels, order, mount, measure]))).toEqual([0, 1, 2, 1]);
		expect(relativeTaskDepths(rows([blogging, order, mount]))).toEqual([0, 0, 1]);
		expect(relativeTaskDepths(rows([mount, panels, order]))).toEqual([0, 0, 1]);
		expect(relativeTaskDepths(rows([panels, mount, plumber, valve]))).toEqual([0, 1, 0, 1]);
		expect(relativeTaskDepths(rows([valve, mount, measure]))).toEqual([0, 0, 0]);
		expect(relativeTaskDepths([])).toEqual([]);
	});

	it('finds the outermost queued ancestor that includes a task', () => {
		const ancestors = taskAncestors(studio);
		const including = (of: ProjectBoardTask, queued: ProjectBoardTask[]) =>
			Option.map(
				queuedAncestor(ancestors.get(taskSelectionKey(of)) ?? [], queued.map(taskSelectionKey)),
				(ancestor) => ancestor.text,
			);
		expect(including(mount, [order, panels])).toEqual(Option.some('Acoustic panels'));
		expect(including(mount, [order, mount])).toEqual(Option.some('Order six panels'));
		expect(including(mount, [mount])).toEqual(Option.none());
		expect(including(panels, [panels])).toEqual(Option.none());
		expect(including(valve, [panels])).toEqual(Option.none());
	});

	it('names the parent in the subtitle only when there is one', () => {
		expect(taskBreadcrumb('Studio', Option.some('Acoustic panels'))).toBe(
			'Studio › Acoustic panels',
		);
		expect(taskBreadcrumb('Studio / Backlog', Option.none())).toBe('Studio / Backlog');
	});
});

describe('queueMove', () => {
	const rows = [
		{ depth: 0, key: 'a' },
		{ depth: 1, key: 'a1' },
		{ depth: 0, key: 'b' },
		{ depth: 0, key: 'c' },
	];

	it('should move a top-level row before the previous top-level row', () => {
		expect(queueMove(rows, 'b', 'up')).toStrictEqual(Option.some({ source: 'b', target: 'a' }));
	});

	it('should move the next top-level row before a row moving down', () => {
		expect(queueMove(rows, 'a', 'down')).toStrictEqual(Option.some({ source: 'b', target: 'a' }));
		expect(queueMove(rows, 'b', 'down')).toStrictEqual(Option.some({ source: 'c', target: 'b' }));
	});

	it('should leave the ends, nested rows and unknown rows in place', () => {
		expect(queueMove(rows, 'a', 'up')).toStrictEqual(Option.none());
		expect(queueMove(rows, 'c', 'down')).toStrictEqual(Option.none());
		expect(queueMove(rows, 'a1', 'up')).toStrictEqual(Option.none());
		expect(queueMove(rows, 'z', 'down')).toStrictEqual(Option.none());
	});
});

describe('queueDropTarget', () => {
	// Rows: A, A1, A2 (nested), B, C, C1.
	const depths = [0, 1, 2, 0, 0, 1];

	it('lands before a top-level block from the upper half of its first row', () => {
		expect(queueDropTarget(depths, 3, true)).toEqual(
			Option.some({
				before: { end: 4, start: 3 },
				block: { end: 4, start: 3 },
				placement: 'before',
			}),
		);
		expect(queueDropTarget(depths, 0, true)).toEqual(
			Option.some({
				before: { end: 3, start: 0 },
				block: { end: 3, start: 0 },
				placement: 'before',
			}),
		);
	});

	it('lands after the whole block from a lower half or any nested row', () => {
		expect(queueDropTarget(depths, 0, false)).toEqual(
			Option.some({
				before: { end: 4, start: 3 },
				block: { end: 3, start: 0 },
				placement: 'after',
			}),
		);
		expect(queueDropTarget(depths, 2, true)).toEqual(
			Option.some({
				before: { end: 4, start: 3 },
				block: { end: 3, start: 0 },
				placement: 'after',
			}),
		);
		expect(queueDropTarget(depths, 3, false)).toEqual(
			Option.some({
				before: { end: 6, start: 4 },
				block: { end: 4, start: 3 },
				placement: 'after',
			}),
		);
	});

	it('goes last after the final block and ignores rows that are not there', () => {
		expect(queueDropTarget(depths, 5, true)).toEqual(
			Option.some({
				before: { end: 6, start: 6 },
				block: { end: 6, start: 4 },
				placement: 'after',
			}),
		);
		expect(queueDropTarget(depths, 6, true)).toEqual(Option.none());
		expect(queueDropTarget(depths, -1, true)).toEqual(Option.none());
	});
});

describe('hasSiblingToward', () => {
	const tasks = [...studio, blogging, otherSection];

	it('should find a sibling past the trees of neighbouring siblings', () => {
		expect(hasSiblingToward(tasks, panels, 'down')).toBe(true);
		expect(hasSiblingToward(tasks, plumber, 'up')).toBe(true);
		expect(hasSiblingToward(tasks, measure, 'up')).toBe(true);
		expect(hasSiblingToward(tasks, order, 'down')).toBe(true);
	});

	it('should stop at the first or last sibling and at the parent boundary', () => {
		expect(hasSiblingToward(tasks, panels, 'up')).toBe(false);
		expect(hasSiblingToward(tasks, plumber, 'down')).toBe(false);
		expect(hasSiblingToward(tasks, order, 'up')).toBe(false);
		expect(hasSiblingToward(tasks, measure, 'down')).toBe(false);
		expect(hasSiblingToward(tasks, mount, 'up')).toBe(false);
		expect(hasSiblingToward(tasks, mount, 'down')).toBe(false);
		expect(hasSiblingToward(tasks, valve, 'up')).toBe(false);
	});

	it('should never reach into another section or note', () => {
		expect(hasSiblingToward(tasks, blogging, 'up')).toBe(false);
		expect(hasSiblingToward(tasks, otherSection, 'down')).toBe(false);
		expect(hasSiblingToward([plumber], valve, 'up')).toBe(false);
	});
});
