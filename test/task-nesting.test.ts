/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { taskSelectionKey, type ProjectBoardTask } from '../src/project-library';
import { relativeTaskDepths, taskAncestors, taskBreadcrumb } from '../src/task-nesting';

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

	it('names the parent in the subtitle only when there is one', () => {
		expect(taskBreadcrumb('Studio', Option.some('Acoustic panels'))).toBe(
			'Studio › Acoustic panels',
		);
		expect(taskBreadcrumb('Studio / Backlog', Option.none())).toBe('Studio / Backlog');
	});
});
