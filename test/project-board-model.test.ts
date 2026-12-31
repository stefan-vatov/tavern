/* eslint-disable eslint/no-magic-numbers */
import { Effect } from 'effect';
import { buildProjectLibrary, projectTasks, taskSelectionKey } from '../src/project-library';
import {
	createProjectBoardModel,
	placeTaskTree,
	queueTaskTree,
	toggleTaskTree,
} from '../src/project-board-model';

const PROJECT_MARKDOWN = `---
Title: Pi
tavern: project
---
# Pi

## In Progress

- [ ] Wire model

## Done

- [x] Existing done
`;

const OTHER_MARKDOWN = `---
Title: Blogging
tavern: project
---
# Blogging

## Backlog

- [ ] Draft post
`;

describe('project board model', () => {
	it.each([
		{ kind: 'backtick', example: ['```md', '- [ ] Example', '```'], expected: ['Real task'] },
		{ kind: 'tilde', example: ['~~~md', '- [ ] Example', '~~~'], expected: ['Real task'] },
		{ kind: 'unfenced', example: ['- [ ] Example'], expected: ['Example', 'Real task'] },
	])('counts only actionable rows for a $kind example', ({ example, expected }) => {
		const path = '04_Projects/Demo.md';
		const markdown = [
			'---',
			'tavern: project',
			'---',
			'# Demo',
			'## Backlog',
			...example,
			'- [ ] Real task',
		].join('\n');
		const library = Effect.runSync(
			buildProjectLibrary({ files: [{ path, markdown }], folders: ['04_Projects'] }),
		);
		const model = createProjectBoardModel({
			boardTaskKeys: [],
			library,
			query: '',
			selectedPath: path,
		});

		expect(model.openTaskCount).toBe(expected.length);
		expect(projectTasks(library).map((task) => task.text)).toEqual(expected);
	});

	it('should derive visible projects, selected project, task counts, and focus queue', () => {
		const library = Effect.runSync(
			buildProjectLibrary({
				files: [
					{ markdown: PROJECT_MARKDOWN, path: '04_Projects/Pi.md' },
					{ markdown: OTHER_MARKDOWN, path: '04_Projects/Blogging.md' },
				],
				folders: ['04_Projects'],
			}),
		);
		const draftPostTask = projectTasks(library).find((task) => task.text === 'Draft post');
		const model = createProjectBoardModel({
			boardTaskKeys: [taskSelectionKey(draftPostTask)],
			library,
			query: 'draft',
			selectedPath: '04_Projects/Pi.md',
		});

		expect(model.visibleProjects.map((project) => project.title)).toEqual(['Blogging']);
		expect(model.selectedProject?.title).toBe('Pi');
		expect(model.openTaskCount).toBe(2);
		expect(model.doneTaskCount).toBe(1);
		expect(model.focusTasks.map((task) => task.text)).toEqual(['Draft post']);
	});

	describe('toggling a task tree', () => {
		it('queues the whole tree when the task itself is not queued', () => {
			expect(toggleTaskTree(['x'], 'p', ['p', 'c'])).toEqual(['x', 'p', 'c']);
		});

		it('queues a parent whose child is already queued as one block where the child was', () => {
			expect(toggleTaskTree(['c', 'x'], 'p', ['p', 'c'])).toEqual(['p', 'c', 'x']);
			expect(toggleTaskTree(['x', 'c', 'y'], 'p', ['p', 'c'])).toEqual(['x', 'p', 'c', 'y']);
		});

		it('takes the whole tree out when the task itself is queued', () => {
			expect(toggleTaskTree(['p', 'x', 'c'], 'p', ['p', 'c'])).toEqual(['x']);
		});

		it('takes only the task tree out, leaving a queued parent alone', () => {
			expect(toggleTaskTree(['p', 'c', 'g'], 'c', ['c', 'g'])).toEqual(['p']);
		});
	});

	describe('queueing a task tree', () => {
		it('appends the tree when none of it is queued', () => {
			expect(queueTaskTree(['x'], ['p', 'c'])).toEqual(['x', 'p', 'c']);
			expect(queueTaskTree([], ['p'])).toEqual(['p']);
		});

		it('gathers queued descendants into the block at the earliest one', () => {
			expect(queueTaskTree(['x', 'g', 'y', 'c'], ['p', 'c', 'g'])).toEqual([
				'x',
				'p',
				'c',
				'g',
				'y',
			]);
		});

		it('leaves a fully queued tree unchanged and ignores empty or repeated keys', () => {
			expect(queueTaskTree(['p', 'c', 'x'], ['p', 'c'])).toEqual(['p', 'c', 'x']);
			expect(queueTaskTree(['x'], ['p', '', 'p'])).toEqual(['x', 'p']);
		});
	});

	describe('placing a task tree', () => {
		it('moves the tree before the first queued key of the target block', () => {
			expect(placeTaskTree(['a', 'b', 'p', 'c', 'x'], ['p', 'c'], ['a', 'b'])).toEqual([
				'p',
				'c',
				'a',
				'b',
				'x',
			]);
			expect(placeTaskTree(['a', 'b', 'x'], ['n'], ['missing', 'x'])).toEqual(['a', 'b', 'n', 'x']);
		});

		it('puts the tree last when the target block is empty or not queued', () => {
			expect(placeTaskTree(['p', 'c', 'x'], ['p', 'c'], [])).toEqual(['x', 'p', 'c']);
			expect(placeTaskTree(['x'], ['n', '', 'n'], ['missing'])).toEqual(['x', 'n']);
		});
	});

	it('keeps completed descendants out of the focus queue when their parent is selected', () => {
		const library = Effect.runSync(
			buildProjectLibrary({
				files: [
					{
						markdown:
							'---\ntavern: project\n---\n## Plan\n- [ ] Parent\n  - [x] Finished child\n  - [ ] Open child\n',
						path: '04_Projects/Pi.md',
					},
				],
				folders: ['04_Projects'],
			}),
		);
		const [parent] = projectTasks(library);
		const model = createProjectBoardModel({
			boardTaskKeys: [taskSelectionKey(parent)],
			library,
			query: '',
			selectedPath: '',
		});
		expect(model.focusTasks.map((task) => task.text)).toEqual(['Parent', 'Open child']);
	});

	it('should select the first project when selected path is unavailable', () => {
		const library = Effect.runSync(
			buildProjectLibrary({
				files: [
					{ markdown: PROJECT_MARKDOWN, path: '04_Projects/Pi.md' },
					{ markdown: OTHER_MARKDOWN, path: '04_Projects/Blogging.md' },
				],
				folders: ['04_Projects'],
			}),
		);

		const model = createProjectBoardModel({
			boardTaskKeys: [],
			library,
			query: '',
			selectedPath: '04_Projects/Missing.md',
		});

		expect(model.selectedProject?.title).toBe('Blogging');
	});
});
