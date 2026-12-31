/* eslint-disable eslint/no-magic-numbers */
import { Effect, Exit } from 'effect';
import { parseDailyNote } from '../src/daily-note';
import { completeProjectTask } from '../src/project-actions';
import { buildProjectLibrary, projectTasks } from '../src/project-library';
import { countMarkdownBlockIds, parseProjectNote, serializeProjectNote } from '../src/project-note';
import { applyTaskDelete } from '../src/task-edit';

const projectMarkdown = (body: string[]): string =>
	['---', 'tavern: project', '---', ...body, ''].join('\n');

describe('project fenced code', () => {
	it.each(['```', '~~~'])('ignores %s examples when counting block identities', (fence) => {
		const lines = [fence, '- [ ] Example ^real', 'Narrative ^real', fence, '- [ ] Real task ^real'];

		expect(countMarkdownBlockIds(lines, 'real')).toBe(1);
		expect(countMarkdownBlockIds([...lines, 'Narrative ^real'], 'real')).toBe(2);
		expect(countMarkdownBlockIds([...lines, '- [ ] Duplicate ^real'], 'real')).toBe(2);
		expect(countMarkdownBlockIds(lines, 'absent')).toBe(0);
	});

	it.each([
		{ name: 'backticks', opening: '```markdown', closing: '```' },
		{ name: 'tildes', opening: '~~~markdown', closing: '~~~' },
		{ name: 'tilde info with backticks', opening: '~~~`markdown', closing: '~~~' },
		{ name: 'indented fences', opening: '   ```markdown', closing: '   ```  ' },
		{ name: 'longer closing fences', opening: '````markdown', closing: '`````' },
	])('keeps $name literal during discovery and task completion', ({ opening, closing }) => {
		const literal = [opening, '## Example section', '- [ ] Example only ^real', closing];
		const markdown = projectMarkdown(['# Demo', '## Backlog', ...literal, '- [ ] Real task ^real']);
		const library = Effect.runSync(
			buildProjectLibrary({
				files: [{ path: '04_Projects/Demo.md', markdown }],
				folders: ['04_Projects'],
			}),
		);
		const [project] = library.projects;

		expect(projectTasks(library).map((task) => task.text)).toEqual(['Real task']);
		expect(project?.note.sections.map((section) => section.name)).toEqual(['Backlog']);
		expect(serializeProjectNote(project!.note)).toBe(markdown);
		expect(Effect.runSync(completeProjectTask(markdown, 'block:real'))).toBe(
			projectMarkdown([
				'# Demo',
				'## Backlog',
				...literal,
				'',
				'## Done',
				'',
				'- [x] Real task ^real',
			]),
		);
	});

	it('ignores fenced headings before the first real title and section', () => {
		const preamble = [
			'```markdown',
			'# Example title',
			'## Example section',
			'- [ ] Example',
			'```',
		];
		const markdown = projectMarkdown([
			...preamble,
			'# Real title',
			'## Backlog',
			'- [ ] Real task',
		]);
		const note = Effect.runSync(parseProjectNote(markdown));

		expect(note.title).toBe('Real title');
		expect(note.preambleLines).toEqual([...preamble, '# Real title']);
		expect(note.sections.map((section) => section.name)).toEqual(['Backlog']);
		expect(note.sections.flatMap((section) => section.tasks).map((task) => task.text)).toEqual([
			'Real task',
		]);
		expect(serializeProjectNote(note)).toBe(markdown);
	});

	it.each([
		['```', '~~~', '``` trailing text', '  ``', '    ```'],
		['~~~', '```', '~~~ trailing text', '  ~~', '    ~~~'],
	])('requires a matching closing fence for %s', (opening, ...falseClosings) => {
		const markdown = projectMarkdown([
			'# Demo',
			'## Backlog',
			opening,
			...falseClosings.flatMap((line) => [line, '- [ ] Still an example']),
			opening,
			'- [ ] Real task',
		]);
		const note = Effect.runSync(parseProjectNote(markdown));

		expect(note.sections.flatMap((section) => section.tasks).map((task) => task.text)).toEqual([
			'Real task',
		]);
		expect(serializeProjectNote(note)).toBe(markdown);
	});

	it('keeps an unclosed fence literal through the end of the note', () => {
		const markdown = projectMarkdown([
			'# Demo',
			'## Backlog',
			'````markdown',
			'```',
			'- [ ] Example ^example',
			'## Not a section',
		]);
		const note = Effect.runSync(parseProjectNote(markdown));

		expect(note.sections.map((section) => section.name)).toEqual(['Backlog']);
		expect(note.sections.flatMap((section) => section.tasks)).toEqual([]);
		expect(serializeProjectNote(note)).toBe(markdown);
		expect(Exit.isFailure(Effect.runSyncExit(completeProjectTask(markdown, 'block:example')))).toBe(
			true,
		);
	});

	it('does not invent a section when all headings are fenced', () => {
		const markdown = projectMarkdown(['# Demo', '~~~', '## Example', '- [ ] Example', '~~~']);
		const note = Effect.runSync(parseProjectNote(markdown));

		expect(note.sections).toEqual([]);
		expect(serializeProjectNote(note)).toBe(markdown);
	});

	it.each(['``markdown', '    ```markdown', '```invalid`info'])(
		'does not open a fence for %s',
		(line) => {
			const markdown = projectMarkdown(['# Demo', '## Backlog', line, '- [ ] Real task']);
			const note = Effect.runSync(parseProjectNote(markdown));

			expect(note.sections.flatMap((section) => section.tasks).map((task) => task.text)).toEqual([
				'Real task',
			]);
			expect(parseDailyNote(markdown).tasks.map((task) => task.text)).toEqual(['Real task']);
			expect(serializeProjectNote(note)).toBe(markdown);
		},
	);

	it('keeps the next task when deleting a tree containing a fence-like text line', () => {
		const markdown = projectMarkdown([
			'## Backlog',
			'- [ ] Remove',
			'  ```invalid`info',
			'- [ ] Keep',
		]);
		const [task] = parseDailyNote(markdown).tasks;
		const result = applyTaskDelete(markdown, task!.lineIndex, 'tree');
		expect(result.markdown).toBe(projectMarkdown(['## Backlog', '- [ ] Keep']));
	});
});
