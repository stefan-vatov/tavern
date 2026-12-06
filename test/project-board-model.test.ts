/* eslint-disable eslint/no-magic-numbers */
import { Effect } from 'effect';
import { buildProjectLibrary, projectTasks, taskSelectionKey } from '../src/project-library';
import {
	addTaskToFocusQueue,
	createProjectBoardModel,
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

	it('should add task keys without duplicates', () => {
		expect(addTaskToFocusQueue(['a'], 'a')).toEqual(['a']);
		expect(addTaskToFocusQueue(['a'], 'b')).toEqual(['a', 'b']);
		expect(addTaskToFocusQueue(['a'], '')).toEqual(['a']);
	});

	describe('toggling a task tree', () => {
		it('queues the whole tree when the task itself is not queued', () => {
			expect(toggleTaskTree(['x'], 'p', ['p', 'c'])).toEqual(['x', 'p', 'c']);
		});

		it('queues a parent whose child is already queued instead of unqueuing the child', () => {
			expect(toggleTaskTree(['c', 'x'], 'p', ['p', 'c'])).toEqual(['c', 'x', 'p']);
		});

		it('takes the whole tree out when the task itself is queued', () => {
			expect(toggleTaskTree(['p', 'x', 'c'], 'p', ['p', 'c'])).toEqual(['x']);
		});

		it('takes only the task tree out, leaving a queued parent alone', () => {
			expect(toggleTaskTree(['p', 'c', 'g'], 'c', ['c', 'g'])).toEqual(['p']);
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
