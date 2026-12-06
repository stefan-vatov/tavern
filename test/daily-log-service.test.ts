/* eslint-disable eslint/no-magic-numbers, eslint/max-statements, eslint/no-ternary */
import { Effect, Option } from 'effect';
import { DailyLogService, type DailyTaskLink } from '../src/daily-log-service';
import { DailyLogStore, type DailyLogVault } from '../src/daily-log-store';
import { parseDailyNote } from '../src/daily-note';
import { parseProjectNote } from '../src/project-note';
import type { ProjectBoardTask } from '../src/project-library';
import type { ProjectVaultFile } from '../src/project-vault';

class MemoryVault implements DailyLogVault {
	readonly files = new Map<string, string>();
	readonly folders = new Set<string>();
	failWritePath: string | undefined = undefined;

	getMarkdownFiles(): ProjectVaultFile[] {
		return [...this.files.keys()].map((path) => ({ path }));
	}
	getAbstractFileByPath(path: string): ProjectVaultFile | null {
		return this.files.has(path) || this.folders.has(path) ? { path } : null;
	}
	async read(file: ProjectVaultFile): Promise<string> {
		return this.contents(file.path);
	}
	async modify(file: ProjectVaultFile, markdown: string): Promise<void> {
		this.contents(file.path);
		if (this.failWritePath === file.path) {
			throw new Error('Disk write failed.');
		}
		this.files.set(file.path, markdown);
	}
	async create(path: string, markdown: string): Promise<ProjectVaultFile> {
		if (this.getAbstractFileByPath(path)) {
			throw new Error('Path exists.');
		}
		this.files.set(path, markdown);
		return { path };
	}
	async createFolder(path: string): Promise<void> {
		if (this.getAbstractFileByPath(path)) {
			throw new Error('Path exists.');
		}
		this.folders.add(path);
	}
	async process(file: ProjectVaultFile, transform: (markdown: string) => string): Promise<string> {
		const result = transform(this.contents(file.path));
		if (this.failWritePath === file.path) {
			throw new Error('Disk write failed.');
		}
		this.files.set(file.path, result);
		return result;
	}
	private contents(path: string): string {
		const markdown = this.files.get(path);
		if (markdown === undefined) {
			throw new Error('File missing.');
		}
		return markdown;
	}
}

const sourcePath = '04_Projects/Project.md';
const day = '2026-10-24';
const dailyPath = 'Daily/2026/10/2026-10-24.md';

const fixture = async () => {
	const vault = new MemoryVault();
	vault.files.set(
		sourcePath,
		'---\ntavern: project\n---\n# Project\n## Work\n- [ ] Same title\n  - [ ] Child\n- [ ] Same title\n',
	);
	const store = new DailyLogStore(vault, () => 'Daily');
	let links: DailyTaskLink[] = [];
	let focused: string[] = [];
	const options = {
		links: () => links,
		saveLinks: async (next: DailyTaskLink[]) => {
			links = structuredClone(next);
		},
		remapTaskKeys: async (mapping: Map<string, string>) => {
			const previous = focused;
			focused = focused.map((key) => mapping.get(key) ?? key).filter(Boolean);
			return async () => {
				focused = previous;
			};
		},
	};
	const service = new DailyLogService(store, options);
	await service.create(day);
	const tasks = (): ProjectBoardTask[] =>
		Effect.runSync(parseProjectNote(vault.files.get(sourcePath)!))
			.sections.flatMap((section) => section.tasks)
			.map((task) => ({ ...task, projectPath: sourcePath, projectTitle: 'Project' }));
	return {
		vault,
		store,
		service,
		options,
		tasks,
		links: () => links,
		focused: () => focused,
		focus: (keys: string[]) => {
			focused = keys;
		},
	};
};

describe('sending project task trees to the displayed daily log', () => {
	it.each(['Parent', 'Child'])(
		'copies the whole mixed tree from %s and keeps repeated sends idempotent',
		async (selected) => {
			const state = await fixture();
			const selectedDay = '2026-10-20';
			const selectedPath = state.store.path(selectedDay);
			const original =
				'---\r\ntavern: project\r\n---\r\n## Work\r\n- [X] Parent\r\n  details **kept**\r\n  - [ ] Child\r\n    > support\r\n  parent continuation\r\n\r\n  - [x] Another child\r\n- [ ] Unrelated\r\n';
			state.vault.files.set(sourcePath, original);
			state.vault.files.set(
				selectedPath,
				'### Plan\r\n- [ ] Existing daily\r\n### Notes\r\nKeep this.\r\n',
			);
			const todayBefore = state.vault.files.get(dailyPath);
			const task = state.tasks().find((candidate) => candidate.text === selected)!;
			state.focus([`${sourcePath}::${task.id}`]);
			const mapping = await state.service.sendProjectTaskToLog(selectedDay, task);
			expect(state.vault.files.get(sourcePath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(original);
			expect(state.vault.files.get(selectedPath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(
				'### Plan\r\n- [ ] Existing daily\r\n- [X] Parent\r\n  details **kept**\r\n  - [ ] Child\r\n    > support\r\n  parent continuation\r\n\r\n  - [x] Another child\r\n### Notes\r\nKeep this.\r\n',
			);
			expect(state.vault.files.get(dailyPath)).toBe(todayBefore);
			const fresh = state.tasks().find((candidate) => candidate.text === selected)!;
			expect(mapping.get(task.id)).toBe(fresh.id);
			expect(fresh.id).not.toBe(task.id);
			expect(state.focused()).toEqual([`${sourcePath}::${fresh.id}`]);
			const before = new Map(state.vault.files);
			const links = structuredClone(state.links());
			await Promise.all([
				state.service.sendProjectTaskToLog(selectedDay, fresh),
				state.service.sendProjectTaskToLog(selectedDay, fresh),
			]);
			expect(state.vault.files).toEqual(before);
			expect(state.links()).toEqual(links);
			const copyChild = parseDailyNote(state.vault.files.get(selectedPath)!).tasks.find(
				(candidate) => candidate.text === 'Child',
			)!;
			await state.service.setTaskChecked(selectedDay, copyChild.id, true);
			expect(state.tasks().find((candidate) => candidate.text === 'Child')!.checked).toBe(true);
			await state.service.setTaskChecked(selectedDay, copyChild.id, false);
			expect(state.tasks().find((candidate) => candidate.text === 'Child')!.checked).toBe(false);
		},
	);

	it('fills a missing child tree under every daily parent copy while preserving an existing branch', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n  - [x] Child ^project-child\n    support kept\n    - [ ] Nested ^project-nested\n',
		);
		const daily =
			'### Later\n- [ ] First ^one\n  - [x] Existing child text ^child-one\n    original support\n    - [ ] Nested ^nested-one\n### Plan\n- [ ] Second ^two\n### Notes\nKeep this.\n';
		state.vault.files.set(dailyPath, daily);
		await state.options.saveLinks([
			{
				source: { path: sourcePath, blockId: 'project-parent' },
				copies: [
					{ path: dailyPath, blockId: 'one' },
					{ path: dailyPath, blockId: 'two' },
				],
				checked: false,
			},
			{
				source: { path: sourcePath, blockId: 'project-child' },
				copies: [{ path: dailyPath, blockId: 'child-one' }],
				checked: true,
			},
			{
				source: { path: sourcePath, blockId: 'project-nested' },
				copies: [{ path: dailyPath, blockId: 'nested-one' }],
				checked: false,
			},
		]);
		await state.service.sendProjectTaskToLog(day, state.tasks()[1]!);
		const next = state.vault.files.get(dailyPath)!;
		expect(next).toContain(
			'### Later\n- [ ] First ^one\n  - [x] Existing child text ^child-one\n    original support\n    - [ ] Nested ^nested-one\n### Plan\n- [ ] Second ^two\n',
		);
		expect(next.replace(/ \^[A-Za-z0-9-]+/g, '')).toContain(
			'### Plan\n- [ ] Second\n  - [x] Child\n    support kept\n    - [ ] Nested\n### Notes\nKeep this.\n',
		);
		const { tasks } = parseDailyNote(next);
		expect(new Set(tasks.map((task) => task.blockId)).size).toBe(6);
		await state.service.sendProjectTaskToLog(day, state.tasks()[0]!);
		expect(state.vault.files.get(dailyPath)).toBe(next);
	});

	it.each(['fresh copy', 'existing hidden root'])(
		'keeps a %s visible when Plan contains nested Notes',
		async (kind) => {
			const state = await fixture();
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n  - [x] Child ^project-child\n    support kept\n',
			);
			const hiddenTree =
				kind === 'existing hidden root'
					? '- [ ] Parent ^daily-parent\n  - [x] Child ^daily-child\n    support kept\n'
					: '';
			state.vault.files.set(
				dailyPath,
				`### Plan\nPlan prose.\n#### Notes\nPrivate prose.\n- [ ] Unrelated hidden\n${hiddenTree}### Following\nFollowing prose.\n`,
			);
			if (kind === 'existing hidden root') {
				await state.options.saveLinks([
					{
						source: { path: sourcePath, blockId: 'project-parent' },
						copies: [{ path: dailyPath, blockId: 'daily-parent' }],
						checked: false,
					},
					{
						source: { path: sourcePath, blockId: 'project-child' },
						copies: [{ path: dailyPath, blockId: 'daily-child' }],
						checked: true,
					},
				]);
			}
			await state.service.sendProjectTaskToLog(day, state.tasks()[0]!);
			expect(state.vault.files.get(dailyPath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(
				'### Plan\nPlan prose.\n- [ ] Parent\n  - [x] Child\n    support kept\n#### Notes\nPrivate prose.\n- [ ] Unrelated hidden\n### Following\nFollowing prose.\n',
			);
		},
	);

	it.each([
		'root',
		'nested heading',
		'child beneath unrelated Notes task',
		'child with an uncovered parent copy',
	])(
		'reveals an existing linked %s in visible Plan without duplicating or moving unrelated work',
		async (hidden) => {
			const state = await fixture();
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n  - [x] Child ^project-child\n    support kept\n',
			);
			const multipleParents = hidden === 'child with an uncovered parent copy';
			const rootHidden = hidden === 'root' || hidden === 'nested heading';
			state.vault.files.set(
				dailyPath,
				rootHidden
					? `### Plan\n- [ ] Unrelated visible\n### Notes\nKeep notes.\n${hidden === 'nested heading' ? '#### Private\n' : ''}- [ ] Parent ^daily-parent\n  - [x] Child ^daily-child\n    support kept\n### Following\nFollowing prose.\n`
					: '### Plan\n- [ ] Parent ^daily-parent\n### Notes\n- [ ] Unrelated hidden\n  - [x] Child ^daily-child\n    support kept\n### Following\nFollowing prose.\n',
			);
			const links: DailyTaskLink[] = [
				{
					source: { path: sourcePath, blockId: 'project-parent' },
					copies: [{ path: dailyPath, blockId: 'daily-parent' }],
					checked: false,
				},
				{
					source: { path: sourcePath, blockId: 'project-child' },
					copies: [{ path: dailyPath, blockId: 'daily-child' }],
					checked: true,
				},
			];
			if (multipleParents) {
				state.vault.files.set(
					dailyPath,
					'### Plan\n- [ ] Parent ^daily-parent\n  - [x] Child ^visible-child\n    original support\n- [ ] Second parent ^second-parent\n### Notes\n- [ ] Unrelated hidden\n  - [x] Child ^daily-child\n    support kept\n### Following\nFollowing prose.\n',
				);
				links[0]!.copies.push({ path: dailyPath, blockId: 'second-parent' });
				links[1]!.copies.unshift({ path: dailyPath, blockId: 'visible-child' });
			}
			await state.options.saveLinks(links);
			await state.service.sendProjectTaskToLog(day, state.tasks()[1]!);
			const markdown = state.vault.files.get(dailyPath)!;
			const { tasks } = parseDailyNote(markdown);
			expect(tasks.filter((task) => task.blockId === 'daily-parent')).toHaveLength(1);
			expect(tasks.filter((task) => task.blockId === 'daily-child')).toHaveLength(1);
			expect(tasks.find((task) => task.blockId === 'daily-parent')!.sectionName).toBe('Plan');
			expect(tasks.find((task) => task.blockId === 'daily-child')!.sectionName).toBe('Plan');
			if (multipleParents) {
				expect(markdown).toContain(
					'- [ ] Parent ^daily-parent\n  - [x] Child ^visible-child\n    original support\n- [ ] Second parent ^second-parent\n  - [x] Child ^daily-child\n    support kept\n',
				);
				expect(tasks.filter((task) => task.text === 'Child')).toHaveLength(2);
			} else {
				expect(markdown).toContain(
					'- [ ] Parent ^daily-parent\n  - [x] Child ^daily-child\n    support kept\n',
				);
			}
			expect(markdown).toContain('### Following\nFollowing prose.\n');
			if (rootHidden) {
				expect(markdown).toContain('### Notes\nKeep notes.\n');
			} else {
				expect(markdown).toContain('### Notes\n- [ ] Unrelated hidden\n');
			}
		},
	);

	it.each([
		'missing daily',
		'missing project',
		'invalid project',
		'missing task',
		'missing registered endpoint',
		'ambiguous registered endpoint',
		'settings',
		'queue',
		'project write',
		'daily write',
	])('keeps notes and references intact on %s failure', async (failure) => {
		const state = await fixture();
		const task = state.tasks()[0]!;
		if (failure === 'missing daily') {
			state.vault.files.delete(dailyPath);
		}
		if (failure === 'missing project') {
			state.vault.files.delete(sourcePath);
		}
		if (failure === 'invalid project') {
			state.vault.files.set(sourcePath, '## Work\n- [ ] Task\n');
		}
		if (failure === 'missing task') {
			task.id = 'block:missing';
		}
		if (failure.includes('registered endpoint')) {
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] Parent ^parent\n',
			);
			task.id = 'block:parent';
			state.vault.files.set(
				dailyPath,
				failure === 'missing registered endpoint'
					? '### Plan\n'
					: '### Plan\n- [ ] First ^copy\n- [ ] Second ^copy\n',
			);
			await state.options.saveLinks([
				{
					source: { path: sourcePath, blockId: 'parent' },
					copies: [{ path: dailyPath, blockId: 'copy' }],
					checked: false,
				},
			]);
		}
		const before = new Map(state.vault.files);
		const links = structuredClone(state.links());
		const modify = vi.spyOn(state.vault, 'modify');
		const create = vi.spyOn(state.vault, 'create');
		if (failure === 'settings') {
			vi.spyOn(state.options, 'saveLinks').mockRejectedValueOnce(new Error('Settings failed.'));
		}
		if (failure === 'queue') {
			vi.spyOn(state.options, 'remapTaskKeys').mockRejectedValueOnce(new Error('Queue failed.'));
		}
		if (failure === 'project write' || failure === 'daily write') {
			state.vault.failWritePath = failure === 'project write' ? sourcePath : dailyPath;
		}
		await expect(state.service.sendProjectTaskToLog(day, task)).rejects.toThrow();
		expect(state.vault.files).toEqual(before);
		expect(state.links()).toEqual(links);
		expect(create).not.toHaveBeenCalled();
		if (!failure.endsWith('write')) {
			expect(modify).not.toHaveBeenCalled();
		}
	});
});

describe('returning daily task trees to a project backlog', () => {
	it.each(['Parent', 'Child'])(
		'returns the entire standalone tree when selecting %s',
		async (selected) => {
			const state = await fixture();
			state.vault.files.set(
				dailyPath,
				'### Plan\r\n- [X] Parent ^parent\r\n  details **kept**\r\n  - [ ] Child ^child\r\n    > support\r\n  parent continuation\r\n\r\n  - [x] Another child ^another\r\n- [ ] Unrelated\r\n### Notes\r\nKeep this.\r\n',
			);
			state.vault.files.set(
				sourcePath,
				'---\r\ntavern: project\r\n---\r\n# Project\r\n## Work\r\n- [ ] Work\r\n## Notes & Decisions\r\nProject notes.\r\n- [ ] Queued\r\n',
			);
			const task = parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
				(candidate) => candidate.text === selected,
			)!;
			const queued = state.tasks()[1]!;
			state.focus([`${sourcePath}::${queued.id}`]);
			const modify = vi.spyOn(state.vault, 'modify');
			const mapping = await state.service.returnTaskToBacklog(day, task.id, sourcePath);
			expect(state.vault.files.get(sourcePath)).toBe(
				'---\r\ntavern: project\r\n---\r\n# Project\r\n## Work\r\n- [ ] Work\r\n## Backlog\r\n\r\n- [X] Parent ^parent\r\n  details **kept**\r\n  - [ ] Child ^child\r\n    > support\r\n  parent continuation\r\n\r\n  - [x] Another child ^another\r\n## Notes & Decisions\r\nProject notes.\r\n- [ ] Queued\r\n',
			);
			expect(state.vault.files.get(dailyPath)).toBe(
				'### Plan\r\n- [ ] Unrelated\r\n### Notes\r\nKeep this.\r\n',
			);
			expect(mapping.get(task.id)).toBe('');
			const movedQueueTask = state.tasks().find((candidate) => candidate.text === 'Queued')!;
			expect(movedQueueTask.id).not.toBe(queued.id);
			expect(state.focused()).toEqual([`${sourcePath}::${movedQueueTask.id}`]);
			expect(modify.mock.calls.map(([file]) => file.path)).toEqual([sourcePath, dailyPath]);
		},
	);

	it.each(['existing tree', 'unregistered child', 'registered child', 'partly represented child'])(
		'keeps every project counterpart in place and merges a %s into each tree',
		async (kind) => {
			const state = await fixture();
			const project =
				'---\ntavern: project\n---\n## Work\n- [ ] Existing ^one\n## Done\n- [x] Second ^two\n';
			const other = 'Daily/2026/10/2026-10-23.md';
			state.vault.files.set(sourcePath, project);
			state.vault.files.set(dailyPath, '### Plan\n- [ ] Daily ^daily\n');
			const links: DailyTaskLink[] = [
				{
					source: { path: dailyPath, blockId: 'daily' },
					copies: [
						{ path: sourcePath, blockId: 'one' },
						{ path: sourcePath, blockId: 'two' },
					],
					checked: false,
				},
			];
			if (kind !== 'existing tree') {
				state.vault.files.set(
					dailyPath,
					'### Plan\n- [ ] Daily ^daily\n  - [x] Child ^daily-child\n    note kept\n    - [ ] Grandchild ^daily-grandchild\n    continuation kept\n\n    - [x] Next ^daily-next\n',
				);
			}
			if (kind === 'registered child' || kind === 'partly represented child') {
				state.vault.files.set(
					other,
					'### Plan\n- [x] Child ^other-child\n  - [ ] Grandchild ^other-grandchild\n  - [x] Next ^other-next\n',
				);
				for (const [id, checked] of [
					['child', true],
					['grandchild', false],
					['next', true],
				] as const) {
					links.push({
						source: { path: other, blockId: `other-${id}` },
						copies: [{ path: dailyPath, blockId: `daily-${id}` }],
						checked,
					});
				}
			}
			if (kind === 'partly represented child') {
				state.vault.files.set(
					sourcePath,
					project.replace(
						'## Done',
						'  - [x] Child ^one-child\n    note kept\n    - [ ] Grandchild ^one-grandchild\n    continuation kept\n\n    - [x] Next ^one-next\n## Done',
					),
				);
				for (const id of ['child', 'grandchild', 'next']) {
					links
						.find((link) => link.source.blockId === `other-${id}`)!
						.copies.push({ path: sourcePath, blockId: `one-${id}` });
				}
			}
			await state.options.saveLinks(links);
			await state.service.returnTaskToBacklog(day, 'block:daily', sourcePath);
			expect(state.vault.files.get(dailyPath)).toBe('### Plan\n');
			expect(
				state
					.links()
					.flatMap((link) => [link.source, ...link.copies])
					.some((endpoint) => endpoint.path === dailyPath),
			).toBe(false);
			if (kind === 'existing tree') {
				expect(state.vault.files.get(sourcePath)).toBe(project);
				expect(state.links()).toEqual([
					{
						source: { path: sourcePath, blockId: 'one' },
						copies: [{ path: sourcePath, blockId: 'two' }],
						checked: false,
					},
				]);
				return;
			}
			const { sections } = Effect.runSync(parseProjectNote(state.vault.files.get(sourcePath)!));
			expect(
				sections.map((section) => [
					section.name,
					section.tasks.map((task) => [task.text, task.indent, task.checked]),
				]),
			).toEqual([
				[
					'Work',
					[
						['Existing', '', false],
						['Child', '  ', true],
						['Grandchild', '    ', false],
						['Next', '    ', true],
					],
				],
				[
					'Done',
					[
						['Second', '', true],
						['Child', '  ', true],
						['Grandchild', '    ', false],
						['Next', '    ', true],
					],
				],
			]);
			const tasks = sections.flatMap((section) => section.tasks);
			expect(tasks.every((task) => task.blockId)).toBe(true);
			expect(new Set(tasks.map((task) => task.blockId)).size).toBe(tasks.length);
			expect(
				state.vault.files
					.get(sourcePath)!
					.replace(/ \^[A-Za-z0-9-]+/g, '')
					.match(
						/  - \[x\] Child\n    note kept\n    - \[ \] Grandchild\n    continuation kept\n\n    - \[x\] Next\n/g,
					),
			).toHaveLength(2);
			const child = state.tasks().find((task) => task.text === 'Child')!;
			await state.service.editProjectTaskPlan(child, {
				text: 'Edited child',
				children: [],
				siblings: [],
			});
			expect(state.tasks().filter((task) => task.text === 'Edited child')).toHaveLength(2);
			if (kind === 'registered child' || kind === 'partly represented child') {
				expect(state.vault.files.get(other)).toContain('Edited child');
			}
		},
	);

	it('merges missing descendants under the existing parent and preserves other linked notes', async () => {
		const state = await fixture();
		const other = '04_Projects/Other.md';
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n  - [x] Existing child ^project-child\n',
		);
		state.vault.files.set(
			other,
			'---\ntavern: project\n---\n## Work\n- [ ] Parent ^other-parent\n  - [x] Existing child ^other-child\n',
		);
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] Parent ^daily-parent\n  - [x] Existing child ^daily-child\n  - [ ] Added\n    note kept\n    - [ ] Nested\n    parent continuation\n\n    - [x] Next nested\n',
		);
		await state.options.saveLinks([
			{
				source: { path: dailyPath, blockId: 'daily-parent' },
				copies: [
					{ path: sourcePath, blockId: 'project-parent' },
					{ path: other, blockId: 'other-parent' },
				],
				checked: false,
			},
			{
				source: { path: other, blockId: 'other-child' },
				copies: [
					{ path: sourcePath, blockId: 'project-child' },
					{ path: dailyPath, blockId: 'daily-child' },
				],
				checked: true,
			},
		]);
		await state.service.returnTaskToBacklog(day, 'block:daily-child', sourcePath);
		for (const path of [sourcePath, other]) {
			const { tasks } = parseDailyNote(state.vault.files.get(path)!);
			expect(tasks.map((task) => [task.text, task.indent, task.checked])).toEqual([
				['Parent', '', false],
				['Existing child', '  ', true],
				['Added', '  ', false],
				['Nested', '    ', false],
				['Next nested', '    ', true],
			]);
			expect(state.vault.files.get(path)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toContain(
				'  - [ ] Added\n    note kept\n    - [ ] Nested\n    parent continuation\n\n    - [x] Next nested\n',
			);
			expect(state.vault.files.get(path)).not.toContain('Backlog');
		}
		expect(
			state
				.links()
				.flatMap((link) => [link.source, ...link.copies])
				.some((endpoint) => endpoint.path === dailyPath),
		).toBe(false);
		const added = parseDailyNote(state.vault.files.get(sourcePath)!).tasks.find(
			(task) => task.text === 'Added',
		)!;
		await state.service.editProjectTaskPlan(
			{
				...state.tasks().find((task) => task.blockId === added.blockId)!,
				projectPath: sourcePath,
				projectTitle: 'Project',
			},
			{ text: 'Edited addition', children: [], siblings: [] },
		);
		expect(state.vault.files.get(other)).toContain('Edited addition');
	});

	it.each([
		'missing project',
		'invalid project',
		'missing endpoint',
		'ambiguous endpoint',
		'ambiguous sibling',
		'block collision',
	])('retains the daily tree without writes on %s', async (failure) => {
		const state = await fixture();
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] Parent ^daily-parent\n  - [ ] Child ^daily-child\n',
		);
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n',
		);
		const links: DailyTaskLink[] = [
			{
				source: { path: sourcePath, blockId: 'project-parent' },
				copies: [{ path: dailyPath, blockId: 'daily-parent' }],
				checked: false,
			},
		];
		if (failure === 'missing project') {
			state.vault.files.delete(sourcePath);
		}
		if (failure === 'invalid project') {
			state.vault.files.set(sourcePath, '## Work\n- [ ] Parent ^project-parent\n');
		}
		if (failure === 'missing endpoint') {
			links[0]!.source.blockId = 'missing';
		}
		if (failure === 'ambiguous endpoint') {
			state.vault.files.set(
				sourcePath,
				`${state.vault.files.get(sourcePath)!}- [ ] Duplicate ^project-parent\n`,
			);
		}
		if (failure === 'ambiguous sibling') {
			state.vault.files.set(
				dailyPath,
				'### Plan\n- [ ] Parent ^daily-parent\n  - [ ] Sibling ^daily-sibling\n  - [ ] Child ^daily-child\n',
			);
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] Parent ^project-parent\n  - [ ] Sibling ^project-sibling\n  - [ ] Another copy ^project-sibling-two\n',
			);
			links.push({
				source: { path: dailyPath, blockId: 'daily-sibling' },
				copies: [
					{ path: sourcePath, blockId: 'project-sibling' },
					{ path: sourcePath, blockId: 'project-sibling-two' },
				],
				checked: false,
			});
		}
		if (failure === 'block collision') {
			state.vault.files.set(
				sourcePath,
				`${state.vault.files.get(sourcePath)!}- [ ] Unrelated ^daily-child\n`,
			);
		}
		await state.options.saveLinks(links);
		const before = new Map(state.vault.files);
		const modify = vi.spyOn(state.vault, 'modify');
		await expect(
			state.service.returnTaskToBacklog(day, 'block:daily-parent', sourcePath),
		).rejects.toThrow();
		expect(state.vault.files).toEqual(before);
		expect(state.links()).toEqual(links);
		expect(modify).not.toHaveBeenCalled();
	});

	it.each(['settings', 'queue', 'destination', 'source'])(
		'rolls back the relocation on %s failure',
		async (failure) => {
			const state = await fixture();
			state.vault.files.set(dailyPath, '### Plan\n- [ ] Parent ^daily-parent\n');
			const other = 'Daily/2026/10/2026-10-23.md';
			state.vault.files.set(other, '### Plan\n- [ ] Other ^other\n');
			const links: DailyTaskLink[] = [
				{
					source: { path: dailyPath, blockId: 'daily-parent' },
					copies: [{ path: other, blockId: 'other' }],
					checked: false,
				},
			];
			await state.options.saveLinks(links);
			state.focus([`${sourcePath}::${state.tasks()[2]!.id}`]);
			const focused = state.focused();
			const before = new Map(state.vault.files);
			const modify = vi.spyOn(state.vault, 'modify');
			if (failure === 'settings') {
				vi.spyOn(state.options, 'saveLinks').mockRejectedValueOnce(new Error('Settings failed.'));
			}
			if (failure === 'queue') {
				vi.spyOn(state.options, 'remapTaskKeys').mockRejectedValueOnce(new Error('Queue failed.'));
			}
			if (failure === 'destination' || failure === 'source') {
				state.vault.failWritePath = failure === 'source' ? dailyPath : sourcePath;
			}
			await expect(
				state.service.returnTaskToBacklog(day, 'block:daily-parent', sourcePath),
			).rejects.toThrow();
			expect(state.vault.files).toEqual(before);
			expect(state.links()).toEqual(links);
			expect(state.focused()).toEqual(focused);
			const writes: Record<string, string[]> = {
				settings: [],
				queue: [],
				destination: [sourcePath],
				source: [sourcePath, dailyPath, sourcePath],
			};
			expect(modify.mock.calls.map(([file]) => file.path)).toEqual(writes[failure]);
		},
	);
});

describe('linked daily log tasks', () => {
	it('delivers cross-note reference changes before a mirrored save resolves so a pending daily drag stays valid', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		state.vault.files.set(
			dailyPath,
			state.vault.files
				.get(dailyPath)!
				.replace('### Notes', '- [ ] Drag source\n- [ ] Drop target\n### Notes'),
		);
		const before = parseDailyNote(state.vault.files.get(dailyPath)!);
		let sourceId = before.tasks.find((task) => task.text === 'Drag source')!.id;
		let targetId = before.tasks.find((task) => task.text === 'Drop target')!.id;
		let resolved = false;
		const received: {
			path: string;
			kind: string;
			mapping: Map<string, string>;
			resolved: boolean;
		}[] = [];
		const unsubscribe = state.service.onTaskReferencesChanged((path, mapping, kind) => {
			received.push({ path, kind, mapping, resolved });
			if (path === dailyPath && kind === 'daily') {
				sourceId = mapping.get(sourceId) ?? sourceId;
				targetId = mapping.get(targetId) ?? targetId;
			}
		});
		const origin = await state.service.editProjectTaskPlan(state.tasks()[0]!, {
			text: 'Renamed',
			children: [{ text: 'Inserted', children: [{ text: 'Nested', children: [] }] }],
			siblings: [],
		});
		resolved = true;
		expect(received.every((receipt) => !receipt.resolved)).toBe(true);
		expect(
			received.find((receipt) => receipt.path === sourcePath && receipt.kind === 'project')!
				.mapping,
		).toEqual(origin);
		expect(
			received.some((receipt) => receipt.path === sourcePath && receipt.kind === 'daily'),
		).toBe(true);
		expect(sourceId).not.toBe(before.tasks.find((task) => task.text === 'Drag source')!.id);
		expect(targetId).not.toBe(before.tasks.find((task) => task.text === 'Drop target')!.id);
		await state.service.moveTask(day, sourceId, { taskId: targetId, placement: 'child' });
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
				(task) => task.text === 'Drag source',
			)!.indent,
		).toBe('  ');
		unsubscribe();
		const count = received.length;
		await state.service.addTaskPlan(day, { text: 'After unsubscribe', children: [], siblings: [] });
		expect(received).toHaveLength(count);
	});

	it('publishes both reference interpretations for standalone captures, including raw project rows outside the project task parser', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			`${state.vault.files.get(sourcePath)!}## Notes & Decisions\n+ [ ] Untouched plus\n- [ ] Later\n`,
		);
		const sourceBefore = parseDailyNote(state.vault.files.get(sourcePath)!).tasks.find(
			(task) => task.text === 'Untouched plus',
		)!;
		state.vault.files.set(
			dailyPath,
			'---\ntavern: project\n---\n## Plan\n- [ ] Existing\n## Notes\n- [ ] Later\n',
		);
		const dailyBefore = parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
			(task) => task.text === 'Later',
		)!;
		const received: { path: string; kind: string; mapping: Map<string, string> }[] = [];
		state.service.onTaskReferencesChanged((path, mapping, kind) => {
			received.push({ path, mapping, kind });
		});
		await state.service.addProjectTaskPlan(sourcePath, 'Work', {
			text: 'Captured project',
			children: [],
			siblings: [],
		});
		const sourceAfter = parseDailyNote(state.vault.files.get(sourcePath)!).tasks.find(
			(task) => task.text === 'Untouched plus',
		)!;
		expect(
			received
				.find((receipt) => receipt.path === sourcePath && receipt.kind === 'daily')!
				.mapping.get(sourceBefore.id),
		).toBe(sourceAfter.id);
		expect(sourceAfter.id).not.toBe(sourceBefore.id);
		await state.service.addTaskPlan(day, {
			text: 'Captured daily',
			children: [{ text: 'Child', children: [] }],
			siblings: [],
		});
		const dailyAfter = parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
			(task) => task.text === 'Later',
		)!;
		expect(
			received
				.find((receipt) => receipt.path === dailyPath && receipt.kind === 'daily')!
				.mapping.get(dailyBefore.id),
		).toBe(dailyAfter.id);
		expect(dailyAfter.id).not.toBe(dailyBefore.id);
		expect(
			received.filter((receipt) => receipt.kind === 'project').map((receipt) => receipt.path),
		).toEqual([sourcePath, dailyPath]);
	});

	it('does not publish a reference receipt for failed or rolled-back operations', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const listener = vi.fn();
		state.service.onTaskReferencesChanged(listener);
		const before = new Map(state.vault.files);
		state.vault.failWritePath = dailyPath;
		await expect(
			state.service.editProjectTaskPlan(state.tasks()[0]!, {
				text: 'Rejected',
				children: [],
				siblings: [],
			}),
		).rejects.toThrow('Disk write failed');
		expect(state.vault.files).toEqual(before);
		expect(listener).not.toHaveBeenCalled();
		state.vault.failWritePath = undefined;
		state.options.remapTaskKeys = async () => {
			throw new Error('Reference save failed.');
		};
		await expect(
			state.service.addProjectTaskPlan(sourcePath, 'Work', {
				text: 'Rejected capture',
				children: [],
				siblings: [],
			}),
		).rejects.toThrow('Reference save failed');
		expect(state.vault.files).toEqual(before);
		expect(listener).not.toHaveBeenCalled();
	});

	it('isolates a failed subscriber from successful writes and other reference subscribers', async () => {
		const state = await fixture();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		state.service.onTaskReferencesChanged(() => {
			throw new Error('Subscriber failed.');
		});
		const received = vi.fn();
		state.service.onTaskReferencesChanged(received);
		await expect(
			state.service.editProjectTaskPlan(state.tasks()[0]!, {
				text: 'Saved',
				children: [],
				siblings: [],
			}),
		).resolves.toBeInstanceOf(Map);
		expect(state.tasks()[0]!.text).toBe('Saved');
		expect(received).toHaveBeenCalled();
		state.service.dispose();
		const calls = received.mock.calls.length;
		await expect(
			state.service.addTaskPlan(day, { text: 'After disposal', children: [], siblings: [] }),
		).rejects.toThrow('disposed');
		expect(received).toHaveBeenCalledTimes(calls);
	});

	it('removes the old queue selection when a cleared row is replaced by an identical draft', async () => {
		const state = await fixture();
		const task = state.tasks().at(-1)!;
		const before = state.vault.files.get(sourcePath);
		const receipts: Map<string, string>[] = [];
		state.service.onTaskReferencesChanged((path, mapping, kind) => {
			if (path === sourcePath && kind === 'project') {
				receipts.push(mapping);
			}
		});
		state.focus([`${sourcePath}::${task.id}`]);
		const mapping = await state.service.editProjectTaskPlan(task, {
			text: '',
			children: [],
			siblings: [{ text: task.text, children: [] }],
		});
		expect(state.vault.files.get(sourcePath)).toBe(before);
		expect(mapping.get(task.id)).toBe('');
		expect(receipts[0]!.get(task.id)).toBe('');
		expect(state.focused()).toEqual([]);
	});

	it.each(['task', 'tree'] as const)(
		'deletes a linked project %s from every endpoint and preserves surviving references',
		async (mode) => {
			const state = await fixture();
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			const [parent, child] = structuredClone(state.links());
			state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			await state.service.deleteProjectTask(state.tasks()[0]!, mode);
			expect(state.tasks().map(({ text, indent }) => ({ text, indent }))).toEqual(
				mode === 'task'
					? [
							{ text: 'Child', indent: '' },
							{ text: 'Same title', indent: '' },
						]
					: [{ text: 'Same title', indent: '' }],
			);
			expect(
				parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => ({
					text: task.text,
					indent: task.indent,
				})),
			).toEqual(mode === 'task' ? [{ text: 'Child', indent: '' }] : []);
			expect(state.links()).toEqual(mode === 'task' ? [child] : []);
			expect(state.links().some((link) => link.source.blockId === parent!.source.blockId)).toBe(
				false,
			);
			expect(state.focused()).toEqual(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			if (mode === 'task') {
				await state.service.setTaskChecked(day, `block:${child!.copies[0]!.blockId}`, true);
				expect(state.tasks().find((task) => task.blockId === child!.source.blockId)!.checked).toBe(
					true,
				);
			}
			await expect(state.service.syncAll()).resolves.toBeUndefined();
		},
	);

	it.each(['task', 'tree'] as const)(
		'deletes a daily %s from its source and both copies of the group in the same note',
		async (mode) => {
			const state = await fixture();
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			const [parent, child] = structuredClone(state.links());
			await state.service.deleteTask(day, `block:${parent!.copies[0]!.blockId}`, mode);
			expect(
				parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => ({
					text: task.text,
					indent: task.indent,
				})),
			).toEqual(
				mode === 'task'
					? [
							{ text: 'Child', indent: '' },
							{ text: 'Child', indent: '' },
						]
					: [],
			);
			expect(state.tasks().map((task) => task.text)).toEqual(
				mode === 'task' ? ['Child', 'Same title'] : ['Same title'],
			);
			expect(state.links()).toEqual(mode === 'task' ? [child] : []);
			if (mode === 'task') {
				await state.service.setTaskChecked(day, `block:${child!.copies[1]!.blockId}`, true);
				expect(state.tasks().find((task) => task.blockId === child!.source.blockId)!.checked).toBe(
					true,
				);
			}
			await expect(state.service.syncAll()).resolves.toBeUndefined();
		},
	);

	it.each(['project', 'daily'] as const)(
		'restores references after a failed %s tree deletion and permits retry',
		async (origin) => {
			const state = await fixture();
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			const links = structuredClone(state.links());
			const focused = [...state.focused()];
			const path = origin === 'project' ? sourcePath : dailyPath;
			const before = state.vault.files.get(path);
			state.vault.failWritePath = path;
			const remove = () =>
				origin === 'project'
					? state.service.deleteProjectTask(state.tasks()[0]!, 'tree')
					: state.service.deleteTask(day, `block:${links[0]!.copies[0]!.blockId}`, 'tree');
			await expect(remove()).rejects.toThrow('Disk write failed');
			expect(state.vault.files.get(path)).toBe(before);
			expect(state.links()).toEqual(links);
			expect(state.focused()).toEqual(focused);
			state.vault.failWritePath = undefined;
			await remove();
			await expect(state.service.syncAll()).resolves.toBeUndefined();
		},
	);

	it('keeps a linked source retryable when reference settings fail, and rolls references back on note-write failure', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
		const source = state.vault.files.get(sourcePath);
		const links = structuredClone(state.links());
		const keys = [...state.focused()];
		const remap = state.options.remapTaskKeys;
		state.options.remapTaskKeys = async () => {
			throw new Error('Settings failed');
		};
		const plan = { text: '', children: [], siblings: [] };
		await expect(state.service.editProjectTaskPlan(state.tasks()[0]!, plan)).rejects.toThrow(
			'Settings failed',
		);
		expect(state.vault.files.get(sourcePath)).toBe(source);
		expect(state.links()).toEqual(links);
		expect(state.focused()).toEqual(keys);
		state.options.remapTaskKeys = remap;
		state.vault.failWritePath = sourcePath;
		await expect(state.service.editProjectTaskPlan(state.tasks()[0]!, plan)).rejects.toThrow(
			'Disk write failed',
		);
		expect(state.vault.files.get(sourcePath)).toBe(source);
		expect(state.links()).toEqual(links);
		expect(state.focused()).toEqual(keys);
		state.options.remapTaskKeys = async (mapping) => {
			const undo = await remap(mapping);
			return async () => {
				await undo();
				throw new Error('Queue rollback failed');
			};
		};
		await expect(state.service.editProjectTaskPlan(state.tasks()[0]!, plan)).rejects.toThrow(
			'Queue rollback failed',
		);
		expect(state.links()).toEqual(links);
		expect(state.vault.files.get(sourcePath)).toBe(source);
		state.options.remapTaskKeys = remap;
		state.vault.failWritePath = undefined;
		await state.service.editProjectTaskPlan(state.tasks()[0]!, plan);
		expect(state.tasks()[0]!.text).toBe('Child');
		await expect(state.service.syncAll()).resolves.toBeUndefined();
	});

	it('clears a parent at every endpoint and retains its promoted child link', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const [parent, child] = structuredClone(state.links());
		await state.service.editTaskPlan(day, `block:${parent!.copies[0]!.blockId}`, {
			text: '',
			children: [],
			siblings: [],
		});
		const daily = parseDailyNote(state.vault.files.get(dailyPath)!);
		expect(daily.tasks.map(({ text, indent }) => ({ text, indent }))).toEqual([
			{ text: 'Child', indent: '' },
		]);
		expect(state.tasks()[0]!.text).toBe('Child');
		expect(state.links()).toEqual([child]);
		await state.service.setTaskChecked(day, daily.tasks[0]!.id, true);
		expect(state.tasks().find((task) => task.blockId === child!.source.blockId)!.checked).toBe(
			true,
		);
		await expect(state.service.syncAll()).resolves.toBeUndefined();
	});

	it('clears a project parent, mirrors its sibling draft, and remaps surviving duplicate queue selections', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const [parent, child] = structuredClone(state.links());
		state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
		await state.service.editProjectTaskPlan(state.tasks()[0]!, {
			text: '',
			children: [],
			siblings: [{ text: 'New sibling', children: [] }],
		});
		expect(state.tasks().map(({ text, indent }) => ({ text, indent }))).toEqual([
			{ text: 'Child', indent: '' },
			{ text: 'New sibling', indent: '' },
			{ text: 'Same title', indent: '' },
		]);
		expect(state.focused()).toEqual(
			[state.tasks()[0], state.tasks()[2]].map((task) => `${sourcePath}::${task!.id}`),
		);
		expect(state.links()[0]).toEqual(child);
		expect(state.links()).toHaveLength(2);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => task.text),
		).toEqual(['Child', 'New sibling']);
		expect(state.links().some((link) => link.source.blockId === parent!.source.blockId)).toBe(
			false,
		);
		await state.service.setTaskChecked(day, `block:${child!.copies[0]!.blockId}`, true);
		expect(state.tasks().find((task) => task.blockId === child!.source.blockId)!.checked).toBe(
			true,
		);
		await expect(state.service.syncAll()).resolves.toBeUndefined();
	});

	it('retains links and source content when clearing a daily row fails to write', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const links = structuredClone(state.links());
		const before = state.vault.files.get(dailyPath);
		state.vault.failWritePath = dailyPath;
		await expect(
			state.service.editTaskPlan(day, `block:${links[0]!.copies[0]!.blockId}`, {
				text: '',
				children: [],
				siblings: [],
			}),
		).rejects.toThrow('Disk write failed');
		expect(state.vault.files.get(dailyPath)).toBe(before);
		expect(state.links()).toEqual(links);
	});

	it('keeps a parent’s indented prose and children together when completing its daily copy', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n# Project\n## Work\n- [ ] Parent\n  Supporting prose\n\n  - [ ] Child\n- [ ] Sibling\n',
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const [parent] = state.links();
		await state.service.setTaskChecked(day, `block:${parent!.copies[0]!.blockId}`, true);
		const source = state.vault.files.get(sourcePath)!;
		expect(source).toContain('## Work\n- [ ] Sibling');
		expect(source).toContain(
			`- [x] Parent ^${parent!.source.blockId}\n  Supporting prose\n\n  - [ ] Child ^${state.links()[1]!.source.blockId}`,
		);
		expect(state.tasks().find((task) => task.text === 'Child')).toMatchObject({
			sectionName: 'Done',
			checked: false,
		});
	});
	it.each([
		{ target: 'own copy', placement: 'child' },
		{ target: 'own descendant', placement: 'child' },
		{ target: 'own descendant', placement: 'before' },
		{ target: 'own descendant', placement: 'after' },
		{ target: 'transitive descendant', placement: 'child' },
	] as const)(
		'rejects a copy that nests its logical tree at $placement of $target before any persistence',
		async ({ target, placement }) => {
			const state = await fixture();
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			const links = structuredClone(state.links());
			let targetId = `block:${links[0]!.copies[0]!.blockId}`;
			if (target === 'own descendant') {
				targetId = `block:${links[1]!.copies[0]!.blockId}`;
			}
			if (target === 'transitive descendant') {
				state.vault.files.set(
					'Other.md',
					'- [ ] External child ^external-b\n  - [ ] Deep child ^deep-c1\n',
				);
				state.vault.files.set(
					dailyPath,
					`${state.vault.files.get(dailyPath)!}- [ ] Deep copy ^deep-c2\n`,
				);
				links[1]!.copies.push({ path: 'Other.md', blockId: 'external-b' });
				links.push({
					source: { path: 'Other.md', blockId: 'deep-c1' },
					copies: [{ path: dailyPath, blockId: 'deep-c2' }],
					checked: false,
				});
				await state.options.saveLinks(links);
				targetId = 'block:deep-c2';
			}
			state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			const before = new Map(state.vault.files);
			const focused = [...state.focused()];
			const save = vi.spyOn(state.options, 'saveLinks');
			const remap = vi.spyOn(state.options, 'remapTaskKeys');
			const listener = vi.fn();
			state.service.onTaskReferencesChanged(listener);
			await expect(
				state.service.copyProjectTask(day, state.tasks()[0]!, { taskId: targetId, placement }),
			).rejects.toThrow('Cannot move a task inside its own children.');
			expect(state.vault.files).toEqual(before);
			expect(state.links()).toEqual(links);
			expect(state.focused()).toEqual(focused);
			expect(save).not.toHaveBeenCalled();
			expect(remap).not.toHaveBeenCalled();
			expect(listener).not.toHaveBeenCalled();
		},
	);

	it.each(['before', 'after'] as const)(
		'allows a parallel copy %s its own root counterpart',
		async (placement) => {
			const state = await fixture();
			await state.service.copyProjectTask(day, state.tasks()[0]!);
			const root = state.links()[0]!;
			const source = state.vault.files.get(sourcePath);
			await state.service.copyProjectTask(day, state.tasks()[0]!, {
				taskId: `block:${root.copies[0]!.blockId}`,
				placement,
			});
			expect(state.vault.files.get(sourcePath)).toBe(source);
			expect(state.links().every((link) => link.copies.length === 2)).toBe(true);
			expect(
				parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => ({
					text: task.text,
					indent: task.indent,
				})),
			).toEqual([
				{ text: 'Same title', indent: '' },
				{ text: 'Child', indent: '  ' },
				{ text: 'Same title', indent: '' },
				{ text: 'Child', indent: '  ' },
			]);
		},
	);

	it('copies a whole subtree with distinct standard IDs, keeps duplicate-title siblings independent and migrates focus', async () => {
		const state = await fixture();
		const [parent, child] = state.tasks();
		state.focus([`${sourcePath}::${parent!.id}`, `${sourcePath}::${child!.id}`]);
		await state.service.copyProjectTask(day, parent!);
		const copied = parseDailyNote(state.vault.files.get(dailyPath)!).tasks;
		const source = state.tasks();
		expect(copied.map((task) => task.text)).toEqual(['Same title', 'Child']);
		expect(source.map((task) => task.text)).toEqual(['Same title', 'Child', 'Same title']);
		expect(source[2]!.blockId).toBeUndefined();
		expect(state.focused()).toEqual(source.slice(0, 2).map((task) => `${sourcePath}::${task.id}`));
		expect(new Set([...source.slice(0, 2), ...copied].map((task) => task.blockId)).size).toBe(4);
		expect(state.links()).toHaveLength(2);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		expect(state.links().map((link) => link.copies.length)).toEqual([2, 2]);
		expect(state.tasks()[0]!.id).toBe(source[0]!.id);
	});

	it('synchronizes regular editor changes both directions after reload and source rename, including unchecking in place', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const link = state.links()[0]!;
		const copyId = link.copies[0]!.blockId;
		const reloaded = new DailyLogService(state.store, state.options);
		state.vault.files.set(
			dailyPath,
			state.vault.files
				.get(dailyPath)!
				.replace(`- [ ] Same title ^${copyId}`, `- [x] Same title ^${copyId}`),
		);
		await reloaded.syncAll();
		expect(state.tasks().find((task) => task.blockId === link.source.blockId)).toMatchObject({
			checked: true,
			sectionName: 'Done',
		});
		const renamed = '04_Projects/Renamed.md';
		state.vault.files.set(
			renamed,
			state.vault.files
				.get(sourcePath)!
				.replace(
					`- [x] Same title ^${link.source.blockId}`,
					`- [ ] Revised in editor ^${link.source.blockId}`,
				),
		);
		state.vault.files.delete(sourcePath);
		await reloaded.renameFile(sourcePath, renamed);
		await reloaded.syncFile(renamed);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
				(task) => task.blockId === copyId,
			),
		).toMatchObject({ checked: false, text: 'Same title' });
		expect(
			Effect.runSync(parseProjectNote(state.vault.files.get(renamed)!)).sections.find(
				(section) => section.name === 'Done',
			)!.tasks[0],
		).toMatchObject({ checked: false, text: 'Revised in editor' });
		expect(state.links()[0]!.source.path).toBe(renamed);
	});

	it('updates all copies from either UI endpoint and leaves unlinked daily tasks local', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.setTaskChecked(day, `block:${state.links()[0]!.copies[1]!.blockId}`, true);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!)
				.tasks.filter((task) => task.text === 'Same title')
				.map((task) => task.checked),
		).toEqual([true, true]);
		const linkedSource = state
			.tasks()
			.find((task) => task.blockId === state.links()[0]!.source.blockId)!;
		expect(state.service.isLinked(linkedSource)).toBe(true);
		const copy = parseDailyNote(state.vault.files.get(dailyPath)!).tasks[0]!;
		expect(state.service.linkedOrigin(dailyPath, copy.id)).toStrictEqual(Option.some(sourcePath));
		expect(state.service.linkedOrigin(dailyPath, 'line:0')).toStrictEqual(Option.none());
		await state.service.setProjectTaskChecked(linkedSource, false);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.every((task) => !task.checked),
		).toBe(true);
		await state.service.addTask(day, 'Local');
		const local = parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
			(task) => task.text === 'Local',
		)!;
		await state.service.setTaskChecked(day, local.id, true);
		expect(
			(await state.service.read(day)).note!.tasks.find((task) => task.id === local.id),
		).toMatchObject({ text: 'Local', checked: true });
		expect(state.tasks().find((task) => task.blockId === linkedSource.blockId)!.checked).toBe(
			false,
		);
		state.vault.files.delete(sourcePath);
		await state.service.setTaskChecked(day, local.id, false);
		expect(
			(await state.service.read(day)).note!.tasks.find((task) => task.id === local.id),
		).toMatchObject({ text: 'Local', checked: false });
	});

	it('mirrors text and nested draft trees across a source and two copies in one note', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.links()[0]!;
		await state.service.editTaskPlan(day, `block:${parent.copies[1]!.blockId}`, {
			text: 'Renamed everywhere',
			children: [{ text: 'New child', children: [{ text: 'New grandchild', children: [] }] }],
			siblings: [],
		});
		const source = state.tasks();
		expect(source.map((task) => task.text)).toEqual([
			'Renamed everywhere',
			'New child',
			'New grandchild',
			'Child',
			'Same title',
		]);
		const daily = parseDailyNote(state.vault.files.get(dailyPath)!);
		expect(daily.tasks.map((task) => task.text)).toEqual([
			'Renamed everywhere',
			'New child',
			'New grandchild',
			'Child',
			'Renamed everywhere',
			'New child',
			'New grandchild',
			'Child',
		]);
		expect(state.links()).toHaveLength(4);
		expect(state.links().every((link) => link.copies.length === 2)).toBe(true);
		const ids = [...source, ...daily.tasks].flatMap((task) => (task.blockId ? [task.blockId] : []));
		expect(new Set(ids).size).toBe(ids.length);
		const newChild = state.links().find((link) => link.source.blockId === source[1]!.blockId)!;
		await state.service.editTask(day, `block:${newChild.copies[0]!.blockId}`, 'Edited child');
		expect(state.tasks()[1]!.text).toBe('Edited child');
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.filter(
				(task) => task.text === 'Edited child',
			),
		).toHaveLength(2);
	});

	it('adopts an older unlinked child inside a linked copy before editing it', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.links()[0]!;
		state.vault.files.set(
			dailyPath,
			state.vault.files
				.get(dailyPath)!
				.replace(
					`- [ ] Same title ^${parent.copies[0]!.blockId}`,
					`- [ ] Same title ^${parent.copies[0]!.blockId}\n  - [ ] Older child ^older`,
				),
		);
		await state.service.editTask(day, 'block:older', 'Now shared');
		expect(state.tasks().filter((task) => task.text === 'Now shared')).toHaveLength(1);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.filter(
				(task) => task.text === 'Now shared',
			),
		).toHaveLength(2);
		const link = state
			.links()
			.find((entry) =>
				[entry.source, ...entry.copies].some((endpoint) => endpoint.blockId === 'older'),
			)!;
		expect(link.source.path).toBe(sourcePath);
		expect(link.copies).toHaveLength(2);
	});

	it('creates a missing destination and its ancestors before nesting every linked tree', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		state.vault.files.set(
			sourcePath,
			`${state.vault.files.get(sourcePath)!}## Destination\n- [ ] Destination parent\n  - [ ] Target\n`,
		);
		const root = state.tasks()[0]!;
		const target = state.tasks().find((task) => task.text === 'Target')!;
		await state.service.moveProjectTaskToPosition(root, target, 'child');
		const source = state.tasks();
		expect(source.find((task) => task.blockId === root.blockId)!.indent).toBe('    ');
		const daily = parseDailyNote(state.vault.files.get(dailyPath)!);
		expect(daily.tasks.filter((task) => task.text === 'Destination parent')).toHaveLength(2);
		expect(daily.tasks.filter((task) => task.text === 'Target')).toHaveLength(2);
		expect(
			daily.tasks.filter((task) => task.text === 'Same title').map((task) => task.indent),
		).toEqual(['    ', '    ']);
		expect(daily.tasks.filter((task) => task.text === 'Child').map((task) => task.indent)).toEqual([
			'      ',
			'      ',
		]);
		expect(state.vault.files.get(dailyPath)).toContain('### Notes');
	});

	it('mirrors section moves and sibling reordering while preserving unrelated narrative', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.tasks()[0]!;
		await state.service.moveProjectTask(parent, 'Waiting');
		expect(state.tasks().find((task) => task.blockId === parent.blockId)!.sectionName).toBe(
			'Waiting',
		);
		expect(parseDailyNote(state.vault.files.get(dailyPath)!).tasks[0]!.sectionName).toBe('Waiting');
		const other = state.tasks().find((task) => !task.blockId)!;
		await state.service.moveProjectTask(other, 'Waiting');
		await state.service.reorderProjectTask(
			state.tasks().find((task) => task.blockId === parent.blockId)!,
			'down',
		);
		expect(
			state
				.tasks()
				.filter((task) => task.sectionName === 'Waiting')
				.map((task) => task.text),
		).toEqual(['Same title', 'Same title', 'Child']);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => task.text),
		).toEqual(['Same title', 'Same title', 'Child']);
	});

	it('places each same-note copy beneath its own corresponding destination group', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] Move me\n  - [ ] Moving child\n- [ ] Destination\n  - [ ] Existing child\n',
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(
			day,
			state.tasks().find((task) => task.text === 'Destination')!,
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(
			day,
			state.tasks().find((task) => task.text === 'Destination')!,
		);
		const moving = state
			.links()
			.find(
				(link) =>
					state.tasks().find((task) => task.blockId === link.source.blockId)?.text === 'Move me',
			)!;
		const target = state
			.links()
			.find(
				(link) =>
					state.tasks().find((task) => task.blockId === link.source.blockId)?.text ===
					'Destination',
			)!;
		await state.service.moveTask(day, `block:${moving.copies[0]!.blockId}`, {
			taskId: `block:${target.copies[0]!.blockId}`,
			placement: 'child',
		});
		const rows = parseDailyNote(state.vault.files.get(dailyPath)!).tasks;
		for (let index = 0; index < 2; index += 1) {
			const root = rows.findIndex((task) => task.blockId === target.copies[index]!.blockId);
			expect(rows[root + 1]!.blockId).toBe(moving.copies[index]!.blockId);
			expect(rows[root + 1]!.indent).toBe('  ');
			expect(rows[root + 2]!.text).toBe('Moving child');
			expect(rows[root + 3]!.text).toBe('Existing child');
		}
	});

	it('mirrors queue copies added inside a linked parent while retaining the original source position', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.links()[0]!;
		const standalone = state.tasks().at(-1)!;
		await state.service.copyProjectTask(day, standalone, {
			taskId: `block:${parent.copies[1]!.blockId}`,
			placement: 'child',
		});
		const original = state.tasks().at(-1)!;
		expect(original.indent).toBe('');
		const added = state.links().find((link) => link.source.blockId === original.blockId)!;
		expect(added.copies).toHaveLength(3);
		expect(added.copies.filter((endpoint) => endpoint.path === sourcePath)).toHaveLength(1);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.filter(
				(task) => task.text === 'Same title' && task.indent === '  ',
			),
		).toHaveLength(2);
		await state.service.deleteTask(
			day,
			`block:${added.copies.find((endpoint) => endpoint.path === dailyPath)!.blockId}`,
			'tree',
		);
		expect(state.tasks().map((task) => task.text)).toEqual(['Same title', 'Child']);
	});

	it('adopts and mirrors a standalone tree moved into a linked parent', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.tasks()[0]!;
		await state.service.moveProjectTaskToPosition(state.tasks().at(-1)!, parent, 'child');
		expect(state.tasks().map((task) => ({ text: task.text, indent: task.indent }))).toEqual([
			{ text: 'Same title', indent: '' },
			{ text: 'Same title', indent: '  ' },
			{ text: 'Child', indent: '  ' },
		]);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => task.text),
		).toEqual(['Same title', 'Same title', 'Child', 'Same title', 'Same title', 'Child']);
		expect(state.links()).toHaveLength(3);
		expect(state.links().every((link) => link.copies.length === 2)).toBe(true);
	});

	it('moves an unlinked parent together with linked descendants and their originally separate sources', async () => {
		const state = await fixture();
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] Local parent ^local-parent\n- [ ] Destination ^destination\n### Notes\nKeep this narrative.\n',
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!, {
			taskId: 'block:local-parent',
			placement: 'child',
		});
		const source = state.tasks()[0]!;
		expect(source.indent).toBe('');
		await state.service.moveTask(day, 'block:local-parent', {
			taskId: 'block:destination',
			placement: 'child',
		});
		expect(state.tasks().find((task) => task.blockId === source.blockId)!.indent).toBe('    ');
		expect(state.tasks().filter((task) => task.text === 'Local parent')).toHaveLength(1);
		expect(state.vault.files.get(dailyPath)).toContain('### Notes\nKeep this narrative.');
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
				(task) => task.text === 'Same title',
			)!.indent,
		).toBe('    ');
	});

	it.each([
		{ operation: 'delete', missing: false },
		{ operation: 'move', missing: false },
		{ operation: 'delete', missing: true },
		{ operation: 'move', missing: true },
	])(
		'preflights and follows recursively linked subtrees for $operation with missing endpoint $missing',
		async ({ operation, missing }) => {
			const state = await fixture();
			const otherPath = 'Other.md';
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] A ^a\n  - [ ] B ^b1\n- [ ] Keep\n',
			);
			state.vault.files.set(
				dailyPath,
				'### Plan\n- [ ] B ^b2\n  - [ ] C ^c1\n### Notes\nDaily narrative.\n',
			);
			state.vault.files.set(
				otherPath,
				`- [ ] C ^${missing ? 'missing' : 'c2'}\n- [ ] Unrelated ^unrelated\n`,
			);
			const links = [
				{
					source: { path: sourcePath, blockId: 'b1' },
					copies: [{ path: dailyPath, blockId: 'b2' }],
					checked: false,
				},
				{
					source: { path: dailyPath, blockId: 'c1' },
					copies: [{ path: otherPath, blockId: 'c2' }],
					checked: false,
				},
			];
			await state.options.saveLinks(links);
			const before = new Map(state.vault.files);
			const mutate = () =>
				operation === 'delete'
					? state.service.deleteProjectTask(state.tasks()[0]!, 'tree')
					: state.service.moveProjectTask(state.tasks()[0]!, 'Waiting');
			if (missing) {
				const save = vi.spyOn(state.options, 'saveLinks');
				const remap = vi.spyOn(state.options, 'remapTaskKeys');
				await expect(mutate()).rejects.toThrow('missing or ambiguous');
				expect(state.vault.files).toEqual(before);
				expect(state.links()).toEqual(links);
				expect(save).not.toHaveBeenCalled();
				expect(remap).not.toHaveBeenCalled();
				return;
			}
			await mutate();
			if (operation === 'delete') {
				expect(state.tasks().map((task) => task.text)).toEqual(['Keep']);
				expect(state.vault.files.get(dailyPath)).toBe('### Plan\n### Notes\nDaily narrative.\n');
				expect(state.vault.files.get(otherPath)).toBe('- [ ] Unrelated ^unrelated\n');
				expect(state.links()).toEqual([]);
			} else {
				for (const path of [sourcePath, dailyPath, otherPath]) {
					const tree = parseDailyNote(state.vault.files.get(path)!).tasks.filter((task) =>
						['A', 'B', 'C'].includes(task.text),
					);
					expect(
						tree.map((task) => ({
							text: task.text,
							indent: task.indent,
							section: task.sectionName,
						})),
					).toEqual([
						{ text: 'A', indent: '', section: 'Waiting' },
						{ text: 'B', indent: '  ', section: 'Waiting' },
						{ text: 'C', indent: '    ', section: 'Waiting' },
					]);
				}
				expect(state.vault.files.get(dailyPath)).toContain('### Notes\nDaily narrative.');
				expect(state.vault.files.get(otherPath)).toContain('- [ ] Unrelated ^unrelated');
			}
		},
	);

	it('adopts an older unlinked addition in a recursively reached counterpart before moving the tree', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] A ^a\n  - [ ] B ^b1\n',
		);
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] B ^b2\n  - [ ] Older C\n### Notes\nKeep this.\n',
		);
		await state.options.saveLinks([
			{
				source: { path: sourcePath, blockId: 'b1' },
				copies: [{ path: dailyPath, blockId: 'b2' }],
				checked: false,
			},
		]);
		await state.service.moveProjectTask(state.tasks()[0]!, 'Waiting');
		for (const path of [sourcePath, dailyPath]) {
			const tree = parseDailyNote(state.vault.files.get(path)!).tasks;
			expect(tree.map((task) => ({ text: task.text, indent: task.indent }))).toEqual([
				{ text: 'A', indent: '' },
				{ text: 'B', indent: '  ' },
				{ text: 'Older C', indent: '    ' },
			]);
		}
		const added = state
			.links()
			.find((link) =>
				state
					.tasks()
					.some((task) => task.text === 'Older C' && task.blockId === link.source.blockId),
			)!;
		expect(added.source.path).toBe(sourcePath);
		expect(added.copies).toHaveLength(1);
		expect(added.copies[0]!.path).toBe(dailyPath);
		expect(added.source.blockId).not.toBe(added.copies[0]!.blockId);
	});

	it.each(['section', 'complete'] as const)(
		'preserves displaced sibling order during a linked tree %s',
		async (operation) => {
			const state = await fixture();
			const otherPath = '04_Projects/Other.md';
			state.vault.files.set(
				sourcePath,
				'---\ntavern: project\n---\n## Work\n- [ ] Parent ^parent\n  - [ ] A ^a-copy\n  - [ ] B ^b-copy\n',
			);
			state.vault.files.set(
				otherPath,
				'---\ntavern: project\n---\n## Work\n- [ ] A ^a-source\n- [ ] B ^b-source\n## Notes & Decisions\nKeep this.\n',
			);
			await state.options.saveLinks([
				{
					source: { path: otherPath, blockId: 'a-source' },
					copies: [{ path: sourcePath, blockId: 'a-copy' }],
					checked: false,
				},
				{
					source: { path: otherPath, blockId: 'b-source' },
					copies: [{ path: sourcePath, blockId: 'b-copy' }],
					checked: false,
				},
			]);
			if (operation === 'section') {
				await state.service.moveProjectTask(state.tasks()[0]!, 'Waiting');
			} else {
				await state.service.setProjectTaskChecked(state.tasks()[0]!, true);
			}
			for (const path of [sourcePath, otherPath]) {
				const { tasks } = parseDailyNote(state.vault.files.get(path)!);
				expect(
					tasks.map((task) => ({ text: task.text, indent: task.indent, checked: task.checked })),
				).toEqual([
					{ text: 'Parent', indent: '', checked: operation === 'complete' },
					{ text: 'A', indent: '  ', checked: false },
					{ text: 'B', indent: '  ', checked: false },
				]);
			}
			expect(state.vault.files.get(otherPath)).toContain('## Notes & Decisions\nKeep this.');
		},
	);

	it('rejects contradictory linked nesting cycles before persisting a tree move', async () => {
		const state = await fixture();
		state.vault.files.set(
			sourcePath,
			'---\ntavern: project\n---\n## Work\n- [ ] A ^a1\n  - [ ] B ^b1\n',
		);
		state.vault.files.set(dailyPath, '### Plan\n- [ ] B ^b2\n  - [ ] A ^a2\n');
		const links = [
			{
				source: { path: sourcePath, blockId: 'a1' },
				copies: [{ path: dailyPath, blockId: 'a2' }],
				checked: false,
			},
			{
				source: { path: sourcePath, blockId: 'b1' },
				copies: [{ path: dailyPath, blockId: 'b2' }],
				checked: false,
			},
		];
		await state.options.saveLinks(links);
		const before = new Map(state.vault.files);
		await expect(state.service.moveProjectTask(state.tasks()[0]!, 'Waiting')).rejects.toThrow(
			'inside its own children',
		);
		expect(state.vault.files).toEqual(before);
		expect(state.links()).toEqual(links);
	});

	it('keeps all notes unchanged if a related endpoint is missing and rolls back an earlier note after a later write fails', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const parent = state.links()[0]!;
		const original = new Map(state.vault.files);
		state.vault.files.set(
			dailyPath,
			state.vault.files.get(dailyPath)!.replace(`^${parent.copies[0]!.blockId}`, '^missing'),
		);
		const source = state.tasks()[0]!;
		await expect(
			state.service.editProjectTaskPlan(source, { text: 'No write', children: [], siblings: [] }),
		).rejects.toThrow('missing or ambiguous');
		expect(state.vault.files.get(sourcePath)).toBe(original.get(sourcePath));
		state.vault.files.set(dailyPath, original.get(dailyPath)!);
		state.vault.failWritePath = dailyPath;
		await expect(
			state.service.editProjectTaskPlan(source, { text: 'No write', children: [], siblings: [] }),
		).rejects.toThrow('Disk write failed');
		expect(state.vault.files).toEqual(original);
	});

	it('retains unresolved links and rejects missing or duplicated blocks before changing another endpoint', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const link = state.links()[0]!;
		const before = state.vault.files.get(dailyPath)!;
		state.vault.files.set(
			sourcePath,
			`${state.vault.files.get(sourcePath)!}- [ ] Collision ^${link.source.blockId}\n`,
		);
		await expect(
			state.service.setTaskChecked(day, `block:${link.copies[0]!.blockId}`, true),
		).rejects.toThrow('missing or ambiguous');
		expect(state.vault.files.get(dailyPath)).toBe(before);
		state.vault.files.delete(sourcePath);
		await expect(state.service.syncAll()).rejects.toThrow('Linked note was not found');
		expect(state.links()).toHaveLength(2);
		expect(state.vault.files.get(dailyPath)).toBe(before);
	});

	it('cancels failed copy relations, permits a retry with stable source IDs and stops queued work on disposal', async () => {
		const state = await fixture();
		const before = state.vault.files.get(dailyPath);
		state.vault.failWritePath = dailyPath;
		await expect(state.service.copyProjectTask(day, state.tasks()[0]!)).rejects.toThrow(
			'Disk write failed',
		);
		expect(state.vault.files.get(dailyPath)).toBe(before);
		expect(state.links()).toEqual([]);
		const sourceIds = state
			.tasks()
			.slice(0, 2)
			.map((task) => task.id);
		state.vault.failWritePath = undefined;
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		expect(sourceIds.every((id) => !id.startsWith('block:'))).toBe(true);
		expect(
			state
				.tasks()
				.slice(0, 2)
				.every((task) => task.id.startsWith('block:')),
		).toBe(true);
		expect(state.links()).toHaveLength(2);
		const copied = state.vault.files.get(dailyPath);
		const queued = state.service.addTask(day, 'Do not write');
		state.service.dispose();
		await expect(queued).rejects.toThrow('disposed');
		expect(state.vault.files.get(dailyPath)).toBe(copied);
	});

	it('rejects generated IDs already used by an unrelated destination block before persisting a relation', async () => {
		const state = await fixture();
		const id = '00000000-0000-4000-8000-000000000001';
		const source = state.vault.files.get(sourcePath)!;
		const destination = `### Plan\n- [x] Unrelated ^tavern-${id}\n`;
		state.vault.files.set(dailyPath, destination);
		vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(id);
		await expect(state.service.copyProjectTask(day, state.tasks()[0]!)).rejects.toThrow(
			'Generated task block ID already exists',
		);
		expect(state.links()).toEqual([]);
		expect(state.vault.files.get(sourcePath)).toBe(source);
		expect(state.vault.files.get(dailyPath)).toBe(destination);
		await state.service.syncAll();
		expect(state.vault.files.get(dailyPath)).toBe(destination);
	});

	it.each([
		{ parent: '  ', child: '\t' },
		{ parent: '\t', child: '      ' },
	])(
		'copies beneath a target using its actual child indentation for $parent and $child',
		async ({ parent, child }) => {
			const state = await fixture();
			state.vault.files.set(
				dailyPath,
				`# Day\r\n## General\r\n### Plan\r\n- [ ] Outer ^outer\r\n${parent}- [ ] Target ^target\r\n${child}- [ ] Existing ^existing\r\n### Notes\r\nNarrative.`,
			);
			state.focus(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			await state.service.copyProjectTask(day, state.tasks()[0]!, {
				taskId: 'block:target',
				placement: 'child',
			});
			expect(state.vault.files.get(dailyPath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(
				`# Day\r\n## General\r\n### Plan\r\n- [ ] Outer\r\n${parent}- [ ] Target\r\n${child}- [ ] Same title\r\n${child}  - [ ] Child\r\n${child}- [ ] Existing\r\n### Notes\r\nNarrative.`,
			);
			expect(state.focused()).toEqual(state.tasks().map((task) => `${sourcePath}::${task.id}`));
			await state.service.editTask(day, 'block:target', 'Edited target');
			expect(
				parseDailyNote(state.vault.files.get(dailyPath)!).tasks.find(
					(task) => task.id === 'block:existing',
				)!.indent,
			).toBe(child);
		},
	);

	it('copies into a missing Plan beneath General while retaining later sections', async () => {
		const state = await fixture();
		state.vault.files.set(
			dailyPath,
			'# Day\n## General\nIntro.\n### Notes\nKeep notes.\n## Other\nOther prose.\n',
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		expect(state.vault.files.get(dailyPath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(
			'# Day\n## General\nIntro.\n### Notes\nKeep notes.\n### Plan\n\n- [ ] Same title\n  - [ ] Child\n\n## Other\nOther prose.\n',
		);
	});

	it('places a project subtree under a nested daily target without disturbing surrounding narrative', async () => {
		const state = await fixture();
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] Daily parent ^daily-parent\n\t- [ ] Target ^target\n\t\t- [ ] Existing ^existing\n### Notes\nKeep this.\n',
		);
		await state.service.copyProjectTask(day, state.tasks()[0]!, {
			taskId: 'block:target',
			placement: 'child',
		});
		expect(state.vault.files.get(dailyPath)!.replace(/ \^[A-Za-z0-9-]+/g, '')).toBe(
			'### Plan\n- [ ] Daily parent\n\t- [ ] Target\n\t\t- [ ] Same title\n\t\t  - [ ] Child\n\t\t- [ ] Existing\n### Notes\nKeep this.\n',
		);
		expect(state.links().map((link) => link.copies[0]!.path)).toEqual([dailyPath, dailyPath]);
	});

	it.each([
		'missing day',
		'missing source',
		'duplicate source',
		'missing target',
		'duplicate target',
	] as const)(
		'rejects a %s before changing project content or saving relations',
		async (invalid) => {
			const state = await fixture();
			if (invalid === 'duplicate source') {
				state.vault.files.set(
					sourcePath,
					'---\ntavern: project\n---\n## Work\n- [ ] One ^same\n- [ ] Two ^same\n',
				);
			}
			if (invalid === 'duplicate target') {
				state.vault.files.set(dailyPath, '### Plan\n- [ ] One ^target\n- [ ] Two ^target\n');
			}
			const task = state.tasks()[0]!;
			const before = state.vault.files.get(sourcePath);
			const beforeDaily = state.vault.files.get(dailyPath);
			const target = invalid.includes('target')
				? { taskId: 'block:target', placement: 'child' as const }
				: undefined;
			const source = invalid === 'missing source' ? { ...task, id: 'block:removed' } : task;
			const message = {
				'missing day': 'Linked note was not found',
				'missing source': 'Source project task was missing or ambiguous',
				'duplicate source': 'Source project task was missing or ambiguous',
				'missing target': 'missing or ambiguous',
				'duplicate target': 'missing or ambiguous',
			}[invalid];
			await expect(
				state.service.copyProjectTask(
					invalid === 'missing day' ? '2026-10-25' : day,
					source,
					target,
				),
			).rejects.toThrow(message);
			expect(state.vault.files.get(sourcePath)).toBe(before);
			expect(state.vault.files.get(dailyPath)).toBe(beforeDaily);
			expect(state.links()).toEqual([]);
		},
	);

	it('propagates a live project-editor completion and ignores later unrelated file changes', async () => {
		const state = await fixture();
		await state.service.copyProjectTask(day, state.tasks()[0]!);
		const link = state.links()[0]!;
		state.vault.files.set(
			sourcePath,
			state.vault.files
				.get(sourcePath)!
				.replace(
					`- [ ] Same title ^${link.source.blockId}`,
					`- [x] Same title ^${link.source.blockId}`,
				),
		);
		await state.service.syncFile(sourcePath);
		expect(
			parseDailyNote(state.vault.files.get(dailyPath)!).tasks.map((task) => task.checked),
		).toEqual([true, false]);
		expect(state.tasks().find((task) => task.blockId === link.source.blockId)).toMatchObject({
			checked: true,
			sectionName: 'Done',
		});
		const before = state.vault.files.get(dailyPath);
		await state.service.syncFile('An unrelated note.md');
		await state.service.syncFile(sourcePath);
		expect(state.vault.files.get(dailyPath)).toBe(before);
	});

	it('edits and rearranges local daily tasks through the service without changing project content', async () => {
		const state = await fixture();
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] First ^first\n- [ ] Second ^second\n### Notes\nNarrative\n',
		);
		const before = state.vault.files.get(sourcePath);
		await state.service.editTask(day, 'block:second', 'Revised second');
		await state.service.moveTask(day, 'block:second', {
			taskId: 'block:first',
			placement: 'before',
		});
		const snapshot = await state.service.read(day);
		expect(snapshot.note!.tasks.map((task) => task.text)).toEqual(['Revised second', 'First']);
		expect(state.vault.files.get(dailyPath)).toBe(
			'### Plan\n- [ ] Revised second ^second\n- [ ] First ^first\n### Notes\nNarrative\n',
		);
		expect(state.vault.files.get(sourcePath)).toBe(before);
		expect(state.service.isLinked(state.tasks()[0]!)).toBe(false);
		await state.service.setProjectTaskChecked(state.tasks()[0]!, true);
		expect(state.tasks().find((task) => task.checked)?.sectionName).toBe('Done');
	});
});

const nextDay = '2026-10-25';
const nextDailyPath = 'Daily/2026/10/2026-10-25.md';
const carryTemplate =
	'# New day\n### Plan\n- [ ] Template item ^template\n### Notes\nNew narrative.\n';

const carryFixture = async (template = carryTemplate) => {
	const state = await fixture();
	const render = vi.fn(async (path: string) => {
		await state.vault.create(path, template);
		return true;
	});
	const store = new DailyLogStore(
		state.vault,
		() => 'Daily',
		() => new Date(),
		render,
	);
	const service = new DailyLogService(store, state.options);
	return { ...state, store, service, render };
};

describe('daily creation carry-forward', () => {
	it('moves whole unfinished task trees after template items while preserving completed trees and surrounding Markdown', async () => {
		const template = carryTemplate.replace(/\n/g, '\r\n');
		const state = await carryFixture(template);
		const openTree =
			'- [ ] Open parent ^open\r\n  continuation **body**\r\n  - [x] Checked child ^checked-child\r\n\t- [ ] Open child ^open-child\r\n';
		const checkedParentTree =
			'- [x] Checked parent ^checked-parent\r\n  - [ ] Unfinished child ^unfinished-child\r\n    detail ^detail\r\n';
		const before = [
			'---\r\nexample: "- [ ] YAML text"\r\n---\r\n# Previous day\r\n### Plan\r\nIntro.\r\n',
			openTree,
			'- [x] Finished parent ^finished\r\n  - [x] Finished child ^finished-child\r\n',
			checkedParentTree,
			'### Notes\r\nKeep narrative.\r\n```md\r\n- [ ] Fenced example\r\n```\r\n',
		].join('');
		state.vault.files.set(dailyPath, before);
		await state.service.create(nextDay);
		expect(state.vault.files.get(dailyPath)).toBe(
			before.replace(openTree, '').replace(checkedParentTree, ''),
		);
		expect(state.vault.files.get(nextDailyPath)).toBe(
			template.replace('### Notes', `${openTree}${checkedParentTree}### Notes`),
		);
		expect(state.links()).toEqual([]);
	});

	it.each([true, false])(
		'removes only the new template placeholder when work carries over: %s',
		async (carry) => {
			const template =
				'# New day\n### Plan\n- [ ] Task\n- [x] Task\n- [ ] Task ^intentional\n- [ ] Task details\n### Notes\n```md\n- [ ] Task\n```\n';
			const state = await carryFixture(template);
			const previous = carry
				? '### Plan\n- [ ] Task\n  - [x] Existing detail ^detail\n'
				: '### Plan\n- [x] Finished work\n';
			state.vault.files.set(dailyPath, previous);
			await state.service.create(nextDay);
			let expected = template;
			if (carry) {
				expected =
					'# New day\n### Plan\n- [x] Task\n- [ ] Task ^intentional\n- [ ] Task details\n- [ ] Task\n  - [x] Existing detail ^detail\n### Notes\n```md\n- [ ] Task\n```\n';
			}
			expect(state.vault.files.get(nextDailyPath)).toBe(expected);
			expect(state.vault.files.get(dailyPath)).toBe(carry ? '### Plan\n' : previous);
		},
	);

	it('finds the latest earlier daily note containing tasks across gaps and taskless notes', async () => {
		const state = await carryFixture();
		const latestPath = 'Daily/2026/09/2026-09-29.md';
		const olderPath = 'Daily/2025/12/2025-12-31.md';
		const latest = '### Plan\n- [ ] Carry this ^carry\n  - [x] Keep child ^child\n';
		const older = '### Plan\n- [ ] Leave older ^older\n';
		state.vault.files.delete(dailyPath);
		state.vault.files.set(latestPath, latest);
		state.vault.files.set(olderPath, older);
		state.vault.files.set('Daily/2026/10/2026-10-23.md', '### Notes\nNo tasks.\n');
		state.vault.files.set('Daily/2026/10/2026-10-26.md', '- [ ] Future\n');
		state.vault.files.set('Daily/2026/10/2026-09-30.md', '- [ ] Wrong folder\n');
		await state.service.create(nextDay);
		expect(state.vault.files.get(latestPath)).toBe('### Plan\n');
		expect(state.vault.files.get(nextDailyPath)).toBe(
			carryTemplate.replace(
				'### Notes',
				'- [ ] Carry this ^carry\n  - [x] Keep child ^child\n### Notes',
			),
		);
		expect(state.vault.files.get(olderPath)).toBe(older);
	});

	it('reports an unreadable candidate rather than moving older work', async () => {
		const state = await carryFixture();
		const olderPath = 'Daily/2026/10/2026-10-20.md';
		state.vault.files.set(olderPath, '- [ ] Older work\n');
		state.vault.files.set(dailyPath, '- [ ] Recent work\n');
		const read = state.vault.read.bind(state.vault);
		vi.spyOn(state.vault, 'read').mockImplementation(async (file) => {
			if (file.path === dailyPath) {
				throw new Error('Read failed');
			}
			return read(file);
		});
		await expect(state.service.create(nextDay)).rejects.toThrow(
			'carry-forward failed: Read failed',
		);
		expect(state.vault.files.get(olderPath)).toBe('- [ ] Older work\n');
		expect(state.vault.files.get(nextDailyPath)).toBe(carryTemplate);
	});

	it('does not revive older unfinished work when the latest note with tasks is complete', async () => {
		const state = await carryFixture();
		const olderPath = 'Daily/2026/10/2026-10-20.md';
		const older = '- [ ] Older work\n';
		state.vault.files.set(olderPath, older);
		state.vault.files.set(dailyPath, '- [x] Completed\n');
		await state.service.create(nextDay);
		expect(state.vault.files.get(nextDailyPath)).toBe(carryTemplate);
		expect(state.vault.files.get(olderPath)).toBe(older);
	});

	it('relocates only selected daily source and copy endpoints and keeps edits and checking synchronized in both directions', async () => {
		const state = await carryFixture();
		const peerDay = '2026-10-20';
		const peerPath = 'Daily/2026/10/2026-10-20.md';
		const project =
			'---\ntavern: project\n---\n## Work\n- [ ] Project source ^project-source\n- [x] Completed source ^completed-source\n';
		const peer = '### Plan\n- [ ] Daily origin ^origin-peer\n';
		state.vault.files.set(sourcePath, project);
		state.vault.files.set(peerPath, peer);
		state.vault.files.set(
			dailyPath,
			'### Plan\n- [ ] Standalone\n- [ ] Daily copy ^daily-copy\n- [ ] Daily origin ^daily-origin\n- [x] Completed copy ^completed-copy\n',
		);
		const links: DailyTaskLink[] = [
			{
				source: { path: sourcePath, blockId: 'project-source' },
				copies: [{ path: dailyPath, blockId: 'daily-copy' }],
				checked: false,
			},
			{
				source: { path: dailyPath, blockId: 'daily-origin' },
				copies: [{ path: peerPath, blockId: 'origin-peer' }],
				checked: false,
			},
			{
				source: { path: sourcePath, blockId: 'completed-source' },
				copies: [{ path: dailyPath, blockId: 'completed-copy' }],
				checked: true,
			},
		];
		await state.options.saveLinks(links);
		await state.service.create(nextDay);
		expect(state.vault.files.get(sourcePath)).toBe(project);
		expect(state.vault.files.get(peerPath)).toBe(peer);
		expect(state.vault.files.get(dailyPath)).toBe(
			'### Plan\n- [x] Completed copy ^completed-copy\n',
		);
		expect(state.links()).toEqual([
			{ ...links[0], copies: [{ path: nextDailyPath, blockId: 'daily-copy' }] },
			{ ...links[1], source: { path: nextDailyPath, blockId: 'daily-origin' } },
			links[2],
		]);
		await state.service.editTask(nextDay, 'block:daily-copy', 'Edited from new day');
		expect(state.tasks().find((task) => task.blockId === 'project-source')!.text).toBe(
			'Edited from new day',
		);
		await state.service.editProjectTaskPlan(
			state.tasks().find((task) => task.blockId === 'project-source')!,
			{ text: 'Edited from project', children: [], siblings: [] },
		);
		expect(state.vault.files.get(nextDailyPath)).toContain('Edited from project ^daily-copy');
		await state.service.setTaskChecked(nextDay, 'block:daily-copy', true);
		expect(state.tasks().find((task) => task.blockId === 'project-source')!.checked).toBe(true);
		await state.service.setProjectTaskChecked(
			state.tasks().find((task) => task.blockId === 'project-source')!,
			false,
		);
		expect(state.vault.files.get(nextDailyPath)).toContain('- [ ] Edited from project ^daily-copy');
		await state.service.editTask(nextDay, 'block:daily-origin', 'Edited origin');
		expect(state.vault.files.get(peerPath)).toContain('Edited origin ^origin-peer');
		await state.service.editTask(peerDay, 'block:origin-peer', 'Edited peer');
		expect(state.vault.files.get(nextDailyPath)).toContain('Edited peer ^daily-origin');
		await state.service.setTaskChecked(peerDay, 'block:origin-peer', true);
		expect(state.vault.files.get(nextDailyPath)).toContain('- [x] Edited peer ^daily-origin');
		await state.service.setTaskChecked(nextDay, 'block:daily-origin', false);
		expect(state.vault.files.get(peerPath)).toContain('- [ ] Edited peer ^origin-peer');
	});

	it('leaves a destination created by another writer untouched when the creator reports no ownership', async () => {
		const state = await carryFixture();
		const previous = '### Plan\n- [ ] Previous work ^previous\n';
		state.vault.files.set(dailyPath, previous);
		state.render.mockImplementationOnce(async (path) => {
			state.vault.files.set(path, 'Another writer created this note.\n');
			return false;
		});
		const modify = vi.spyOn(state.vault, 'modify');
		await state.service.create(nextDay);
		expect(state.vault.files.get(nextDailyPath)).toBe('Another writer created this note.\n');
		expect(state.vault.files.get(dailyPath)).toBe(previous);
		expect(modify).not.toHaveBeenCalled();
	});

	it.each(['existing destination', 'template failure'] as const)(
		'leaves older work untouched for %s',
		async (scenario) => {
			const state = await carryFixture();
			const previous = '### Plan\n- [ ] Yesterday ^yesterday\n';
			const olderPath = 'Daily/2026/10/2026-10-23.md';
			const older = '### Plan\n- [ ] Older work ^older\n';
			state.vault.files.set(dailyPath, previous);
			state.vault.files.set(olderPath, older);
			if (scenario === 'existing destination') {
				state.vault.files.set(nextDailyPath, 'Existing note.\n');
			}
			if (scenario === 'template failure') {
				state.render.mockRejectedValueOnce(new Error('Templater failed.'));
				await expect(state.service.create(nextDay)).rejects.toThrow('Templater failed');
				expect(state.vault.files.has(nextDailyPath)).toBe(false);
			} else {
				await state.service.create(nextDay);
				expect(state.vault.files.get(nextDailyPath)).toBe('Existing note.\n');
			}
			expect(state.vault.files.get(olderPath)).toBe(older);
			expect(state.vault.files.get(dailyPath)).toBe(previous);
			if (scenario === 'existing destination') {
				expect(state.render).not.toHaveBeenCalled();
			}
			expect(state.links()).toEqual([]);
		},
	);

	it.each(['task', 'prose'] as const)(
		'rejects a destination %s block collision before changing notes or relations',
		async (kind) => {
			const template = carryTemplate.replace(
				'### Notes',
				`${kind === 'task' ? '- [ ] Collision' : 'A paragraph'} ^collision\n### Notes`,
			);
			const state = await carryFixture(template);
			const previous = '### Plan\n- [ ] First ^first\n- [ ] Second ^collision\n';
			state.vault.files.set(dailyPath, previous);
			const modify = vi.spyOn(state.vault, 'modify');
			const save = vi.spyOn(state.options, 'saveLinks');
			await expect(state.service.create(nextDay)).rejects.toThrow('already exists');
			expect(state.vault.files.get(dailyPath)).toBe(previous);
			expect(state.vault.files.get(nextDailyPath)).toBe(template);
			expect(modify).not.toHaveBeenCalled();
			expect(save).not.toHaveBeenCalled();
			expect(state.links()).toEqual([]);
		},
	);

	it.each([
		'ambiguous selected block',
		'missing peer note',
		'missing peer block',
		'ambiguous peer block',
	] as const)('preflights every selected tree and linked counterpart with %s', async (invalid) => {
		const state = await carryFixture();
		let previous =
			'### Plan\n- [ ] First ^first\n- [x] Parent ^parent\n  - [ ] Linked child ^child\n';
		if (invalid === 'ambiguous selected block') {
			previous += 'Conflicting paragraph ^child\n';
		}
		state.vault.files.set(dailyPath, previous);
		state.vault.files.set(sourcePath, '- [ ] Peer ^peer\n');
		const otherPath = 'Other.md';
		if (invalid !== 'missing peer note') {
			state.vault.files.set(
				otherPath,
				invalid === 'missing peer block'
					? '- [ ] Missing ^other\n'
					: `- [ ] Other peer ^other-peer\n${invalid === 'ambiguous peer block' ? 'Conflicting paragraph ^other-peer\n' : ''}`,
			);
		}
		const links: DailyTaskLink[] = [
			{
				source: { path: sourcePath, blockId: 'peer' },
				copies: [
					{ path: dailyPath, blockId: 'child' },
					{ path: otherPath, blockId: 'other-peer' },
				],
				checked: false,
			},
		];
		await state.options.saveLinks(links);
		const before = new Map(state.vault.files);
		const modify = vi.spyOn(state.vault, 'modify');
		const save = vi.spyOn(state.options, 'saveLinks');
		await expect(state.service.create(nextDay)).rejects.toThrow(
			invalid === 'missing peer note' ? 'Linked note was not found' : 'missing or ambiguous',
		);
		expect(state.vault.files).toEqual(new Map([...before, [nextDailyPath, carryTemplate]]));
		expect(state.links()).toEqual(links);
		expect(modify).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
	});

	it.each(['settings', 'destination write', 'previous write'] as const)(
		'restores the template baseline and previous work after a failed %s',
		async (failure) => {
			const template = carryTemplate.replace('- [ ] Template item ^template', '- [ ] Task');
			const state = await carryFixture(template);
			const previous = '### Plan\n- [ ] Linked work ^daily-copy\n';
			state.vault.files.set(dailyPath, previous);
			const links: DailyTaskLink[] = [
				{
					source: { path: sourcePath, blockId: 'project-source' },
					copies: [{ path: dailyPath, blockId: 'daily-copy' }],
					checked: false,
				},
			];
			state.vault.files.set(sourcePath, '- [ ] Project work ^project-source\n');
			await state.options.saveLinks(links);
			const before = new Map(state.vault.files);
			const modify = vi.spyOn(state.vault, 'modify');
			if (failure === 'settings') {
				vi.spyOn(state.options, 'saveLinks').mockRejectedValueOnce(new Error('Settings failed.'));
			} else {
				state.vault.failWritePath = failure === 'destination write' ? nextDailyPath : dailyPath;
			}
			await expect(state.service.create(nextDay)).rejects.toThrow(
				failure === 'settings' ? 'Settings failed' : 'Disk write failed',
			);
			expect(state.vault.files).toEqual(new Map([...before, [nextDailyPath, template]]));
			expect(state.links()).toEqual(links);
			if (failure === 'settings') {
				expect(modify).not.toHaveBeenCalled();
			} else {
				expect(modify.mock.calls.map(([file]) => file.path)).toEqual(
					failure === 'destination write'
						? [nextDailyPath]
						: [nextDailyPath, dailyPath, nextDailyPath],
				);
			}
		},
	);
});

describe('moving unresolved tasks to today', () => {
	const todayFixture = async () => {
		const state = await fixture();
		const store = new DailyLogStore(
			state.vault,
			() => 'Daily',
			() => new Date(2026, 9, 25, 12),
		);
		return { ...state, service: new DailyLogService(store, state.options) };
	};

	it('moves unfinished trees from any earlier day into an existing today note', async () => {
		const state = await todayFixture();
		const open = '- [ ] Open ^open\n  - [x] Done child ^done-child\n';
		state.vault.files.set(dailyPath, `### Plan\n${open}- [x] Finished ^finished\n`);
		state.vault.files.set(nextDailyPath, '### Plan\n- [ ] Existing ^existing\n');
		await state.service.moveUnresolvedToToday(day);
		expect(state.vault.files.get(dailyPath)).toBe('### Plan\n- [x] Finished ^finished\n');
		expect(state.vault.files.get(nextDailyPath)).toBe(
			`### Plan\n- [ ] Existing ^existing\n${open}`,
		);
	});

	it('creates a missing today note through the creation path, then moves unresolved trees', async () => {
		const state = await todayFixture();
		const render = vi.fn(async (path: string) => {
			await state.vault.create(path, '# New day\n### Plan\n- [ ] Task\n');
			return true;
		});
		const service = new DailyLogService(
			new DailyLogStore(
				state.vault,
				() => 'Daily',
				() => new Date(2026, 9, 25, 12),
				render,
			),
			state.options,
		);
		const open = '- [ ] Open ^open\n  - [x] Done child ^done-child\n';
		state.vault.files.set(dailyPath, `### Plan\n${open}- [x] Finished ^finished\n`);
		await service.moveUnresolvedToToday(day);
		expect(render).toHaveBeenCalledOnce();
		expect(state.vault.files.get(dailyPath)).toBe('### Plan\n- [x] Finished ^finished\n');
		expect(state.vault.files.get(nextDailyPath)).toBe(`# New day\n### Plan\n${open}`);
	});

	it('rejects today as the source', async () => {
		const state = await todayFixture();
		await expect(state.service.moveUnresolvedToToday(nextDay)).rejects.toThrow();
	});
});
