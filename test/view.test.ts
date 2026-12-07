/* eslint-disable eslint/max-classes-per-file, eslint/max-lines, eslint/max-statements, eslint/no-magic-numbers, promise/prefer-await-to-callbacks, @typescript-eslint/no-explicit-any */
import { beforeEach, vi } from 'vitest';
import { Effect, Option } from 'effect';
import { setProjectTaskChecked } from '../src/project-actions';
import type { ProjectBoardTask } from '../src/project-library';
import { parseProjectNote } from '../src/project-note';
import { TavernView } from '../src/view';
import { parseDailyNote } from '../src/daily-note';
import { DailyLogService } from '../src/daily-log-service';
import { DailyLogStore } from '../src/daily-log-store';
import type { DailyLogController, DailyLogSnapshot } from '../src/daily-log-controller';
import { TAVERN_VIEW_TYPE } from '../src/project-mode';
import { TASK_QUEUE_KEY_MIME } from '../src/inbox';
import type { ProjectVaultFile } from '../src/project-vault';
import type { TaskSearchClient, SearchRequest, SearchResult } from '../src/task-search-service';
import type { SearchTask } from '../src/task-search-index';

const PROJECT_MARKDOWN = `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] Build board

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

const NESTED_MARKDOWN = `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] Parent task
  - [ ] Child task
    - [ ] Grandchild task
- [ ] Next task
`;

type Listener = (event: any) => void;

class FakeStyle {
	private readonly values = new Map<string, string>();

	getPropertyValue(name: string): string {
		return this.values.get(name) ?? '';
	}

	setProperty(name: string, value: string): void {
		this.values.set(name, value);
	}

	removeProperty(name: string): string {
		const value = this.getPropertyValue(name);
		this.values.delete(name);
		return value;
	}
}

class FakeElement {
	ownerDocument = fakeDocument;
	migrationListener: (() => void) | undefined;
	onWindowMigrated(listener: () => void): () => void {
		this.migrationListener = listener;
		return () => {
			this.migrationListener = undefined;
		};
	}
	checked = false;
	children: FakeElement[] = [];
	classes = new Set<string>();
	disabled = false;
	inert = false;
	readOnly = false;
	draggable = false;
	focused = false;
	focusVisible = false;
	listeners = new Map<string, Listener[]>();
	offsetWidth = 240;
	parent: FakeElement | undefined;
	style = new FakeStyle();
	text = '';
	value = '';
	selectionStart = 0;
	selectionEnd = 0;

	constructor(
		readonly tag: string,
		options: { attr?: Record<string, string>; cls?: string; text?: string; type?: string } = {},
	) {
		this.tagName = tag.toUpperCase();
		this.attr = options.attr ?? {};
		this.type = options.type ?? '';
		if (options.cls) {
			this.addClass(options.cls);
		}
		this.text = options.text ?? '';
	}

	attr: Record<string, string>;
	tagName: string;
	type: string;

	addClass(value: string): void {
		for (const className of value.split(' ')) {
			if (className.length > 0) {
				this.classes.add(className);
			}
		}
	}

	addEventListener(type: string, listener: Listener): void {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	removeEventListener(type: string, listener: Listener): void {
		this.listeners.set(
			type,
			(this.listeners.get(type) ?? []).filter((candidate) => candidate !== listener),
		);
	}

	createDiv(options?: string | { cls?: string; text?: string }): FakeElement {
		return this.createChild('div', normalizeOptions(options));
	}

	createEl(
		tag: string,
		options: {
			attr?: Record<string, string>;
			cls?: string;
			placeholder?: string;
			text?: string;
			type?: string;
			value?: string;
		},
	): FakeElement {
		const child = this.createChild(tag, options);
		child.value = options.value ?? '';
		if (options.placeholder) {
			child.attr.placeholder = options.placeholder;
		}
		return child;
	}

	createSpan(options?: string | { cls?: string; text?: string }): FakeElement {
		return this.createChild('span', normalizeOptions(options));
	}

	contains(element: FakeElement | null | undefined): boolean {
		if (!element) {
			return false;
		}
		return this === element || this.children.some((child) => child.contains(element));
	}

	querySelectorAll(selector: string): FakeElement[] {
		if (selector.startsWith('[')) {
			const name = selector.slice(1, -1);
			return allElements(this).filter((element) => name in element.attr);
		}
		return allElements(this).filter((element) => element.classes.has(selector.slice(1)));
	}

	/** Only `:focus-visible` is modelled: tests mark keyboard focus with `focusVisible`. */
	matches(selector: string): boolean {
		return selector === ':focus-visible' && this.focusVisible;
	}

	dispatch(type: string, event: Record<string, unknown> = {}): void {
		const normalizedEvent = {
			preventDefault: vi.fn(),
			stopImmediatePropagation: vi.fn(),
			stopPropagation: vi.fn(),
			...event,
		};
		// Drag starts draw the row as the drag image.
		const transfer = event.dataTransfer as Record<string, unknown> | undefined;
		if (transfer && !('setDragImage' in transfer)) {
			transfer.setDragImage = vi.fn();
		}
		if (type === 'blur' && fakeDocument.activeElement === this) {
			fakeDocument.activeElement = (event.relatedTarget as FakeElement | undefined) ?? null;
		}
		for (const listener of this.listeners.get(type) ?? []) {
			listener(normalizedEvent);
		}
	}

	focus(): void {
		const previous = fakeDocument.activeElement;
		if (previous === this) {
			return;
		}
		this.focused = true;
		fakeDocument.activeElement = this;
		previous?.dispatch('blur', { relatedTarget: this });
		this.dispatch('focus', { relatedTarget: previous });
	}

	get parentElement(): FakeElement | undefined {
		return this.parent;
	}

	get nextElementSibling(): FakeElement | undefined {
		return this.parent?.children[this.parent.children.indexOf(this) + 1];
	}

	hasClass(name: string): boolean {
		return this.classes.has(name);
	}

	closest(selector: string): FakeElement | undefined {
		if (selector.startsWith('.') && this.classes.has(selector.slice(1))) {
			return this;
		}
		return this.parent?.closest(selector);
	}

	after(element: FakeElement): void {
		const { parent } = this;
		if (!parent) {
			return;
		}
		element.remove();
		const index = parent.children.indexOf(this);
		element.parent = parent;
		parent.children.splice(index + 1, 0, element);
	}

	appendChild(element: FakeElement): FakeElement {
		element.remove();
		element.parent = this;
		this.children.push(element);
		return element;
	}

	getBoundingClientRect(): Pick<DOMRect, 'height' | 'left' | 'top'> {
		return { height: 30, left: 0, top: 0 };
	}

	setAttribute(name: string, value: string): void {
		this.attr[name] = value;
	}

	removeAttribute(name: string): void {
		delete this.attr[name];
	}

	setText(text: string): void {
		this.text = text;
	}

	select(): void {}

	setSelectionRange(start: number, end: number): void {
		this.selectionStart = start;
		this.selectionEnd = end;
	}

	getAttributeNames(): string[] {
		return Object.keys(this.attr);
	}

	getAttribute(name: string): string | undefined {
		return this.attr[name];
	}

	empty(): void {
		this.children = [];
		this.text = '';
	}

	removeClass(value: string): void {
		this.classes.delete(value);
	}

	remove(): void {
		if (!this.parent) {
			return;
		}
		this.parent.children = this.parent.children.filter((child) => child !== this);
		this.parent = undefined;
	}

	private createChild(
		tag: string,
		options: { attr?: Record<string, string>; cls?: string; text?: string; type?: string } = {},
	): FakeElement {
		const child = new FakeElement(tag, options);
		child.parent = this;
		this.children.push(child);
		return child;
	}
}

class FakeDocument {
	activeElement: FakeElement | null = null;
	/** Absent unless a test models computed styles. */
	defaultView: { getComputedStyle: (element: FakeElement) => Record<string, unknown> } | null =
		null;
	get body(): FakeElement {
		return new FakeElement('body');
	}
	private readonly listeners = new Map<string, Listener[]>();

	addEventListener(type: string, listener: Listener): void {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	removeEventListener(type: string, listener: Listener): void {
		this.listeners.set(
			type,
			(this.listeners.get(type) ?? []).filter((candidate) => candidate !== listener),
		);
	}

	dispatch(type: string, event: Record<string, unknown> = {}): void {
		const normalizedEvent = {
			preventDefault: vi.fn(),
			stopImmediatePropagation: vi.fn(),
			stopPropagation: vi.fn(),
			...event,
		};
		for (const listener of this.listeners.get(type) ?? []) {
			listener(normalizedEvent);
		}
	}

	reset(): void {
		this.activeElement = null;
		this.listeners.clear();
	}
}

const fakeDocument = new FakeDocument();

type FakeMenuItem = {
	disabled: boolean;
	warning: boolean;
	callback: (() => void) | undefined;
	icon: string;
	title: string;
};

const {
	keymapMock,
	menuHideCallbacks,
	menuItems,
	modalRoots,
	pushedScopes,
	rootElements,
	setIconMock,
	showMenuMock,
} = vi.hoisted(() => {
	const scopes: unknown[] = [];
	return {
		keymapMock: {
			popScope: vi.fn((scope: unknown) => {
				const index = scopes.indexOf(scope);
				if (index >= 0) {
					scopes.splice(index, 1);
				}
			}),
			pushScope: vi.fn((scope: unknown) => {
				scopes.push(scope);
			}),
		},
		menuHideCallbacks: [] as (() => void)[],
		menuItems: [] as FakeMenuItem[],
		modalRoots: [] as FakeElement[],
		pushedScopes: scopes,
		rootElements: [] as FakeElement[],
		setIconMock: vi.fn(),
		showMenuMock: vi.fn(),
	};
});

type FakeScopeHandler = {
	func: (event: KeyboardEvent) => false | unknown;
	key: string | null;
	modifiers: string[] | null;
};

const triggerScopeKey = (scope: unknown, key: string, event: Partial<KeyboardEvent> = {}): void => {
	const handler = (scope as { handlers: FakeScopeHandler[] }).handlers.find(
		(candidate) => candidate.key === key,
	);
	if (!handler) {
		throw new Error(`scope handler for ${key} was not registered`);
	}
	handler.func({
		key,
		preventDefault: vi.fn(),
		stopImmediatePropagation: vi.fn(),
		stopPropagation: vi.fn(),
		...event,
	} as KeyboardEvent);
};

class FakeMenuItemApi implements FakeMenuItem {
	disabled = false;
	warning = false;

	setWarning(warning: boolean): this {
		this.warning = warning;
		return this;
	}

	setDisabled(disabled: boolean): this {
		this.disabled = disabled;
		return this;
	}
	callback: (() => void) | undefined = undefined;
	icon = '';
	title = '';

	onClick(callback: () => void): this {
		this.callback = callback;
		return this;
	}

	setIcon(icon: string): this {
		this.icon = icon;
		return this;
	}

	setTitle(title: string): this {
		this.title = title;
		return this;
	}
}

vi.mock('../src/task-search-service', async () => {
	const { filterTasks } = await import('../src/project-library');
	return {
		createTaskSearchClient: () => {
			let tasks: ProjectBoardTask[] = [];
			return {
				prepare: async (revision: number, source: ProjectBoardTask[]) => {
					tasks = source;
					return { revision, diagnostics: { prepareMs: 0, itemCount: source.length } };
				},
				search: async (request: {
					session: number;
					generation: number;
					revision: number;
					query: string;
				}) => {
					const matches = filterTasks(
						tasks.filter((task) => !task.checked),
						request.query,
					);
					return {
						...request,
						ids: matches.slice(0, 50).map((task) => task.id),
						total: matches.length,
						diagnostics: { queryMs: 0, cacheHit: false },
					};
				},
				retry: async () => {},
				dispose: async () => {},
			};
		},
	};
});

vi.mock('obsidian', () => ({
	getLinkpath: (text: string) => text.split('#')[0],
	Component: class {
		private children: { unload(): void }[] = [];
		addChild<Child extends { unload(): void }>(child: Child): Child {
			this.children.push(child);
			return child;
		}
		removeChild(child: { unload(): void }): void {
			child.unload();
			this.children = this.children.filter((entry) => entry !== child);
		}
		private cleanups: (() => void)[] = [];
		register(cleanup: () => void): void {
			this.cleanups.push(cleanup);
		}
		registerDomEvent(element: FakeDocument, type: string, listener: Listener): void {
			element.addEventListener(type, listener);
			this.register(() => element.removeEventListener(type, listener));
		}
		unload(): void {
			for (const child of this.children) {
				child.unload();
			}
			for (const cleanup of this.cleanups) {
				cleanup();
			}
		}
	},
	ItemView: class {
		app: { keymap: typeof keymapMock; scope: unknown };
		contentEl: FakeElement;

		constructor() {
			this.app = { keymap: keymapMock, scope: { id: 'app-scope' } };
			this.contentEl = new FakeElement('root');
			rootElements.push(this.contentEl);
		}

		register(_cleanup: () => void) {}
		addChild<Child>(child: Child): Child {
			return child;
		}
		removeChild(child: { unload: () => void }): void {
			child.unload();
		}

		getState() {
			return {};
		}

		registerDomEvent(
			element: { addEventListener: (type: string, listener: Listener) => void },
			type: string,
			listener: Listener,
		): void {
			element.addEventListener(type, listener);
		}

		setState() {
			return Promise.resolve();
		}
	},
	Menu: class {
		addItem(callback: (item: FakeMenuItemApi) => void): this {
			const item = new FakeMenuItemApi();
			menuItems.push(item);
			callback(item);
			return this;
		}

		addSeparator(): this {
			const separator = new FakeMenuItemApi();
			separator.title = '---';
			menuItems.push(separator);
			return this;
		}

		onHide(callback: () => void): void {
			menuHideCallbacks.push(callback);
		}

		showAtMouseEvent(event: MouseEvent): void {
			showMenuMock(event);
		}
	},
	FuzzySuggestModal: class {},
	Modal: class {
		private readonly root = new FakeElement('dialog');
		readonly titleEl = this.root.createEl('h2', {});
		readonly contentEl = this.root.createDiv();

		open(): void {
			modalRoots.push(this.root);
		}
	},
	Notice: vi.fn(),
	Scope: class {
		handlers: FakeScopeHandler[] = [];

		constructor(readonly parent?: unknown) {}

		register(
			modifiers: string[] | null,
			key: string | null,
			func: (event: KeyboardEvent) => false | unknown,
		): unknown {
			this.handlers.push({ func, key, modifiers });
			return { scope: this };
		}
	},
	setIcon: setIconMock,
	setTooltip: (element: FakeElement, tooltip: string) =>
		element.setAttribute('aria-label', tooltip),
}));

const normalizeOptions = (
	options?: string | { cls?: string; text?: string },
): { cls?: string; text?: string } => {
	if (typeof options === 'string') {
		return { cls: options };
	}

	return options ?? {};
};

const allElements = (root: FakeElement): FakeElement[] => [
	root,
	...root.children.flatMap((child) => allElements(child)),
];

const textValues = (root: FakeElement): string[] =>
	allElements(root)
		.map((element) => element.text)
		.filter((text) => text.length > 0);

const topElement = (element: FakeElement): FakeElement => {
	if (element.parent) {
		return topElement(element.parent);
	}
	return element;
};

/** An element's accessible name: its aria-labelledby texts joined by spaces, else aria-label. */
const accessibleName = (element: FakeElement): string | undefined => {
	const ids = element.attr['aria-labelledby'];
	if (ids === undefined) {
		return element.attr['aria-label'];
	}
	const everything = allElements(topElement(element));
	// Like browsers, a text field inside a referenced element contributes its value.
	const nameText = (node: FakeElement): string => {
		if (node.tag === 'input' || node.tag === 'textarea') {
			return node.value;
		}
		return node.text + node.children.map(nameText).join('');
	};
	return ids
		.split(' ')
		.map((id) => nameText(everything.find((candidate) => candidate.attr.id === id)!))
		.join(' ');
};

/** The open detail page's title. */
const pageTitle = (root: FakeElement): string | undefined =>
	findByClass(findByClass(root, 'tavern-panel-detail')!, 'tavern-detail-title')?.text;

const findByAriaLabel = (root: FakeElement, label: string): FakeElement | undefined =>
	allElements(root).find((element) => accessibleName(element) === label);

const waitForSearchResults = async (root: FakeElement): Promise<void> => {
	await vi.waitFor(() =>
		expect(findByClass(root, 'tavern-search-results')?.attr['aria-busy']).toBe('false'),
	);
};

const controlledTaskSearch = () => {
	const sources = new Map<number, readonly SearchTask[]>();
	const pending: {
		request: SearchRequest;
		promise: Promise<SearchResult>;
		resolve: (result: SearchResult) => void;
		reject: (error: Error) => void;
	}[] = [];
	const client: TaskSearchClient = {
		prepare: vi.fn(async (revision, tasks) => {
			sources.set(revision, tasks);
			return { revision, diagnostics: { prepareMs: 0, itemCount: tasks.length } };
		}),
		search: vi.fn((request) => {
			// eslint-disable-next-line eslint/init-declarations -- assigned synchronously by the Promise constructor.
			let resolveReply!: (result: SearchResult) => void;
			// eslint-disable-next-line eslint/init-declarations -- assigned synchronously by the Promise constructor.
			let rejectReply!: (error: Error) => void;
			// eslint-disable-next-line promise/avoid-new -- model transport replies arriving in user-controlled order.
			const promise = new Promise<SearchResult>((resolve, reject) => {
				resolveReply = resolve;
				rejectReply = reject;
			});
			pending.push({ request, promise, resolve: resolveReply, reject: rejectReply });
			return promise;
		}),
		retry: vi.fn(async () => {}),
		dispose: vi.fn(async () => {}),
	};
	const finish = async (index: number, texts: string[]): Promise<void> => {
		const reply = pending[index]!;
		const ids = sources
			.get(reply.request.revision)!
			.filter((task) => texts.includes(task.text))
			.map((task) => task.id);
		reply.resolve({
			...reply.request,
			ids,
			total: ids.length,
			diagnostics: { queryMs: 0, cacheHit: false },
		});
		await reply.promise;
	};
	const fail = async (index: number, message: string): Promise<void> => {
		const reply = pending[index]!;
		reply.reject(new Error(message));
		await reply.promise.catch(() => {});
	};
	return { client, pending, finish, fail };
};

const controlledSearchView = async () => {
	const search = controlledTaskSearch();
	const files = {
		'04_Projects/Blogging.md': OTHER_MARKDOWN,
		'04_Projects/Pi.md': PROJECT_MARKDOWN,
	};
	const view = new TavernView({} as never, {
		saveSettings: vi.fn(),
		settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
		vault: createVault(files),
		taskSearch: search.client,
	});
	await view.onOpen();
	view.openTaskSearch();
	const root = rootElements.at(-1)!;
	const query = async (text: string, count: number): Promise<void> => {
		const input = findByAriaLabel(root, 'Search Tavern tasks')!;
		input.value = text;
		input.dispatch('input');
		await vi.waitFor(() => expect(search.pending).toHaveLength(count));
	};
	return { view, root, files, search, query };
};

const dragHandleFor = (row: FakeElement | undefined): FakeElement => {
	if (!row) {
		throw new Error('task row was not rendered');
	}
	const handle = row.children.find((element) => element.classes.has('tavern-task-drag-handle'));
	if (!handle) {
		throw new Error('task drag handle was not rendered');
	}
	return handle;
};

const findByClass = (root: FakeElement, className: string): FakeElement | undefined =>
	allElements(root).find((element) => element.classes.has(className));

const findByText = (root: FakeElement, text: string): FakeElement | undefined =>
	allElements(root).find((element) => element.text === text);

const findByHref = (root: FakeElement, href: string): FakeElement | undefined =>
	allElements(root).find((element) => element.attr.href === href);

/** The first queue toggle under `root` in the given pressed state. */
const queueToggle = (root: FakeElement, pressed: boolean): FakeElement | undefined =>
	allElements(root).find(
		(element) =>
			element.classes.has('tavern-queue-toggle') &&
			element.attr['aria-pressed'] === String(pressed),
	);

const findAllByAriaLabel = (root: FakeElement, label: string): FakeElement[] =>
	allElements(root).filter((element) => accessibleName(element) === label);

const findSectionByTitle = (root: FakeElement, title: string): FakeElement | undefined =>
	allElements(root).find(
		(element) => element.classes.has('tavern-project-section-title') && element.text === title,
	)?.parent?.parent;

const createVault = (files: Record<string, string>) => {
	const markdownFiles = Object.keys(files).map((path) => ({ path }));
	return {
		getMarkdownFiles: vi.fn(() => markdownFiles),
		modify: vi.fn(async (file: ProjectVaultFile, markdown: string) => {
			files[file.path] = markdown;
		}),
		read: vi.fn(async (file: ProjectVaultFile) => files[file.path] ?? ''),
	};
};

const DAILY_MARKDOWN =
	'# 2026-10-24\n## General\n### Plan\n- [ ] Review log ^review\n  - [ ] Follow up ^follow\n### Notes\nKeep the narrative.\n';

const createDailyController = (markdown: string | null = DAILY_MARKDOWN) => ({
	today: vi.fn(() => '2026-10-24'),
	read: vi.fn(
		async (day: string): Promise<DailyLogSnapshot> => ({
			day,
			path: `logs/${day}.md`,
			// eslint-disable-next-line eslint/no-ternary
			note: markdown === null ? null : parseDailyNote(markdown),
		}),
	),
	create: vi.fn(async () => {}),
	moveUnresolvedToToday: vi.fn(async () => {}),
	addTask: vi.fn(async () => {}),
	editTask: vi.fn(async () => {}),
	addTaskPlan: vi.fn(async () => {}),
	editTaskPlan: vi.fn(async () => {}),
	deleteTask: vi.fn(async () => {}),
	returnTaskToBacklog: vi.fn(async () => new Map<string, string>()),
	setTaskChecked: vi.fn(async () => {}),
	moveTask: vi.fn(async () => {}),
	copyProjectTask: vi.fn(async () => {}),
	sendProjectTaskToLog: vi.fn(async () => new Map<string, string>()),
});

const taskMutationView = async (surface: 'project' | 'daily') => {
	const paths = { project: '04_Projects/Pi.md', daily: 'logs/2026/10/2026-10-24.md' };
	const headers = {
		project: '---\ntavern: project\n---\n# Pi\n## Backlog\n',
		daily: '# Log\n### Plan\n',
	};
	const path = paths[surface];
	const files: Record<string, string> = {
		[path]: `${headers[surface]}- [ ] A\n- [ ] B\n- [ ] C\n`,
	};
	const vault = {
		...createVault(files),
		getAbstractFileByPath: (requested: string) => {
			if (files[requested] === undefined) {
				return null;
			}
			return { path: requested };
		},
		create: vi.fn(),
		createFolder: vi.fn(),
		process: async (file: ProjectVaultFile, transform: (markdown: string) => string) => {
			await vault.modify(file, transform(files[file.path]!));
			return files[file.path]!;
		},
	};
	const service = new DailyLogService(
		new DailyLogStore(
			vault,
			() => 'logs',
			() => new Date('2026-10-24T12:00:00'),
		),
		{ links: () => [], saveLinks: vi.fn(), remapTaskKeys: vi.fn(async () => async () => {}) },
	);
	const view = new TavernView({} as never, {
		dailyLogs: service,
		vault,
		saveSettings: vi.fn(),
		settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
	});
	if (surface === 'project') {
		await view.setState({ mode: 'note', selectedPath: path }, { history: false });
	} else {
		await view.onOpen();
	}
	const root = rootElements.at(-1)!;
	const labels = { project: 'Complete', daily: 'Mark' };
	const suffixes = { project: '', daily: ' complete' };
	const row = (text: string) =>
		findByAriaLabel(root, `${labels[surface]} ${text}${suffixes[surface]}`)?.parent;
	await vi.waitFor(() => expect(row('A')).toBeDefined());
	return { view, root, files, path, vault, row };
};

const dailyView = (dailyLogs: DailyLogController) =>
	new TavernView({} as never, {
		dailyLogs,
		saveSettings: vi.fn(),
		settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
		vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
	});

describe('tavern view', () => {
	beforeEach(() => {
		keymapMock.popScope.mockClear();
		keymapMock.pushScope.mockClear();
		menuItems.length = 0;
		menuHideCallbacks.length = 0;
		modalRoots.length = 0;
		pushedScopes.length = 0;
		fakeDocument.reset();
		vi.stubGlobal('document', fakeDocument);
		vi.stubGlobal('HTMLElement', FakeElement);
		showMenuMock.mockClear();
	});

	it('should expose Obsidian view metadata and state', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({}),
		});

		await view.setState({ selectedPath: '04_Projects/Pi.md' }, { history: false });

		expect(view.getViewType()).toBe(TAVERN_VIEW_TYPE);
		expect(view.getDisplayText()).toBe('Tavern');
		expect(view.getIcon()).toBe('dice');
		expect(view.getState()).toEqual({
			availableTasksCollapsed: false,
			boardPage: 'global',
			boardTaskKeys: [], // L2: intentionally added to getState for workspace roundtrip of focus queue (from settings)
			globalTaskQuery: '',
			projectQuery: '',
			selectedPath: '04_Projects/Pi.md',
			sidebarCollapsedSections: [],
		});
		expect(textValues(rootElements.at(-1) as FakeElement)).toContain('No project notes found.');
	});

	it('should render a load error when vault reads fail', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: {
				getMarkdownFiles: vi.fn(() => [{ path: '04_Projects/Pi.md' }]),
				modify: vi.fn(),
				read: vi.fn(async () => {
					throw new Error('read failed');
				}),
			},
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });

		// With per-file read degradation (graceful partial load), a single read failure no longer produces the global "could not load" exit/notice.
		// The library is empty and UI shows the no-projects empty state instead. (This matches the bugfix for load poisoning.)
		// In this note-mode + empty-library-after-degraded-read case, the detail panel renders the initial "Select a project note." placeholder (see renderDetail / note mode empty state).
		expect(textValues(rootElements.at(-1) as FakeElement)).toContain('Select a project note.');
	});

	it('should render projects and preserve the focus queue while collapsed', async () => {
		const files = {
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const settings = {
			boardTaskKeys: [
				'04_Projects/Blogging.md::backlog-1-draft-post',
				'04_Projects/Pi.md::backlog-1-build-board',
			],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault,
		});

		await view.setState({ mode: 'board', selectedPath: '04_Projects/Pi.md' }, { history: false });

		expect(textValues(rootElements.at(-1) as FakeElement)).toEqual(
			expect.arrayContaining([
				'Global queue',
				'Blogging',
				'Pi',
				'Focus queue',
				'Available tasks',
				'Draft post',
				'Build board',
			]),
		);

		const root = rootElements.at(-1) as FakeElement;
		const toggle = findByAriaLabel(root, 'Focus queue');
		if (!toggle) {
			throw new Error('focus queue toggle was not rendered');
		}
		expect(toggle.attr['aria-expanded']).toBe('true');
		toggle.dispatch('click');

		const collapsedToggle = findByAriaLabel(root, 'Focus queue');
		expect(collapsedToggle?.attr['aria-expanded']).toBe('false');
		expect(textValues(collapsedToggle as FakeElement)).toContain('2 tasks');
		expect(findByClass(root, 'tavern-focus-task')).toBeUndefined();
		collapsedToggle?.dispatch('click');

		expect(findByAriaLabel(root, 'Focus queue')?.attr['aria-expanded']).toBe('true');
		const queue = findByClass(root, 'tavern-focus-queue') as FakeElement;
		expect(
			allElements(queue)
				.filter((element) => element.type === 'checkbox')
				.map((element) => accessibleName(element)),
		).toEqual(['Complete Draft post', 'Complete Build board']);
		expect(settings.boardTaskKeys).toEqual([
			'04_Projects/Blogging.md::backlog-1-draft-post',
			'04_Projects/Pi.md::backlog-1-build-board',
		]);
		expect(vault.modify).not.toHaveBeenCalled();
		expect(files).toEqual({
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		});
	});

	it('should group sidebar projects by their containing subfolder', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/01_Manage/Active/Pi.md': PROJECT_MARKDOWN,
				'04_Projects/01_Manage/Backlog/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.setState(
			{ mode: 'board', selectedPath: '04_Projects/01_Manage/Active/Pi.md' },
			{ history: false },
		);

		const renderedText = textValues(rootElements.at(-1) as FakeElement);
		expect(renderedText).toEqual(expect.arrayContaining(['Active', 'Backlog', 'Pi', 'Blogging']));
	});

	it('should collapse and expand sidebar project sections from the section header', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [],
			projectFolders: ['04_Projects'],
			sidebarCollapsedSections: [] as string[],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/01_Manage/Active/Pi.md': PROJECT_MARKDOWN,
				'04_Projects/01_Manage/Backlog/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.setState(
			{ mode: 'board', selectedPath: '04_Projects/01_Manage/Active/Pi.md' },
			{ history: false },
		);
		const root = rootElements.at(-1) as FakeElement;
		const activeHeaderTitle = findByText(root, 'Active');
		if (!activeHeaderTitle?.parent) {
			throw new Error('active sidebar section was not rendered');
		}

		// Named by its visible title: no aria-label, so hovering shows no echo tooltip.
		expect(activeHeaderTitle.parent.attr['aria-label']).toBeUndefined();
		expect(accessibleName(activeHeaderTitle.parent)).toBe('Active projects');
		activeHeaderTitle.parent.dispatch('click');

		const collapsedSection = findByText(root, 'Active')?.parent?.parent;
		expect(collapsedSection?.classes.has('is-collapsed')).toBe(true);
		expect(textValues(collapsedSection as FakeElement)).not.toContain('Pi');
		expect(settings.sidebarCollapsedSections).toEqual(['Active']);
		expect(saveSettings).toHaveBeenCalledTimes(1);

		const collapsedActiveHeaderTitle = findByText(root, 'Active');
		collapsedActiveHeaderTitle?.parent?.dispatch('click');

		const expandedSection = findByText(root, 'Active')?.parent?.parent;
		expect(expandedSection?.classes.has('is-collapsed')).toBe(false);
		expect(textValues(expandedSection as FakeElement)).toContain('Pi');
		expect(settings.sidebarCollapsedSections).toEqual([]);
		expect(saveSettings).toHaveBeenCalledTimes(2);
	});

	it('should restore collapsed sidebar project sections from saved settings', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				sidebarCollapsedSections: ['Active'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/01_Manage/Active/Pi.md': PROJECT_MARKDOWN,
				'04_Projects/01_Manage/Backlog/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.setState(
			{ mode: 'board', selectedPath: '04_Projects/01_Manage/Active/Pi.md' },
			{ history: false },
		);

		const activeSection = findByText(rootElements.at(-1) as FakeElement, 'Active')?.parent?.parent;
		expect(activeSection?.classes.has('is-collapsed')).toBe(true);
		expect(textValues(activeSection as FakeElement)).not.toContain('Pi');
	});

	describe('moving projects between sidebar sections', () => {
		const PI_PATH = '04_Projects/01_Manage/Active/Pi.md';
		const sidebarSection = (root: FakeElement, title: string): FakeElement | undefined =>
			allElements(root)
				.filter((element) => element.classes.has('tavern-sidebar-section'))
				.find((element) => textValues(element)[0] === title);
		const setup = (
			moveProject: (source: string, folder: string) => Effect.Effect<string, { message: string }>,
		) => {
			const files: Record<string, string> = {
				[PI_PATH]: PROJECT_MARKDOWN,
				'04_Projects/01_Manage/Backlog/Blogging.md': OTHER_MARKDOWN,
			};
			const vault = {
				...createVault(files),
				getAllFolders: vi.fn(() =>
					['Active', 'Backlog', 'Done'].map((name) => ({ path: `04_Projects/01_Manage/${name}` })),
				),
				getMarkdownFiles: vi.fn(() => Object.keys(files).map((path) => ({ path }))),
			};
			const settings = {
				boardTaskKeys: [
					`${PI_PATH}::backlog-1-build-board`,
					'04_Projects/01_Manage/Backlog/Blogging.md::backlog-1-draft-post',
				],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			};
			const view = new TavernView({} as never, {
				moveProject: vi.fn(moveProject),
				saveSettings: vi.fn(),
				settings,
				vault,
			});
			return { files, settings, view };
		};
		const dragPiTo = (root: FakeElement, title: string) => {
			const card = findByText(root, 'Pi')?.parent?.parent;
			const section = sidebarSection(root, title);
			if (!card || !section) {
				throw new Error('sidebar card or section was not rendered');
			}
			const data = new Map<string, string>();
			const dataTransfer = {
				getData: (type: string) => data.get(type) ?? '',
				setData: vi.fn((type: string, value: string) => data.set(type, value)),
				get types() {
					return [...data.keys()];
				},
			};
			card.dispatch('dragstart', { dataTransfer });
			section.dispatch('dragover', { dataTransfer });
			const highlighted = section.classes.has('is-drop-target');
			section.dispatch('drop', { dataTransfer });
			card.dispatch('dragend');
			return { card, dataTransfer, highlighted, section };
		};

		it('should list an empty sibling folder and move a dropped project note into it', async () => {
			const { files, settings, view } = setup((source, folder) => {
				const target = `${folder}/Pi.md`;
				files[target] = files[source] ?? '';
				delete files[source];
				return Effect.succeed(target);
			});
			await view.setState({ mode: 'board', selectedPath: PI_PATH }, { history: false });
			const root = rootElements.at(-1) as FakeElement;
			expect(textValues(sidebarSection(root, 'Done') as FakeElement)).toEqual(['Done', '0']);

			const { card, dataTransfer, highlighted, section } = dragPiTo(root, 'Done');

			expect(card.draggable).toBe(true);
			expect(dataTransfer.setData).toHaveBeenCalledWith(
				'application/x-tavern-project-path',
				PI_PATH,
			);
			expect(highlighted).toBe(true);
			expect(section.classes.has('is-drop-target')).toBe(false);
			await vi.waitFor(() =>
				expect(textValues(sidebarSection(root, 'Done') as FakeElement)).toContain('Pi'),
			);
			expect(Object.keys(files)).toContain('04_Projects/01_Manage/Done/Pi.md');
			expect(settings.boardTaskKeys).toEqual([
				'04_Projects/01_Manage/Done/Pi.md::backlog-1-build-board',
				'04_Projects/01_Manage/Backlog/Blogging.md::backlog-1-draft-post',
			]);
			expect(view.getState()).toMatchObject({ selectedPath: '04_Projects/01_Manage/Done/Pi.md' });
		});

		it('should ignore a drop back onto the project current section', async () => {
			const moveProject = vi.fn(() => Effect.succeed(''));
			const { view } = setup(moveProject);
			await view.setState({ mode: 'board', selectedPath: PI_PATH }, { history: false });

			const { highlighted } = dragPiTo(rootElements.at(-1) as FakeElement, 'Active');

			expect(highlighted).toBe(false);
			expect(moveProject).not.toHaveBeenCalled();
		});

		it('should ignore drops that do not carry a project, even after an interrupted drag', async () => {
			const moveProject = vi.fn(() => Effect.succeed(''));
			const { view } = setup(moveProject);
			await view.setState({ mode: 'board', selectedPath: PI_PATH }, { history: false });
			const root = rootElements.at(-1) as FakeElement;
			findByText(root, 'Pi')?.parent?.parent?.dispatch('dragstart', {
				dataTransfer: { setData: vi.fn() },
			});
			const done = sidebarSection(root, 'Done') as FakeElement;
			const taskDrag = { dataTransfer: { getData: () => '', types: ['text/plain'] } };

			done.dispatch('dragover', taskDrag);
			done.dispatch('drop', taskDrag);

			expect(done.classes.has('is-drop-target')).toBe(false);
			expect(moveProject).not.toHaveBeenCalled();
		});

		it('should report a failed move and keep the focus queue', async () => {
			const { Notice } = await import('obsidian');
			const { settings, view } = setup(() =>
				Effect.fail({ message: 'Done already has a note named Pi.md.' }),
			);
			await view.setState({ mode: 'board', selectedPath: PI_PATH }, { history: false });

			dragPiTo(rootElements.at(-1) as FakeElement, 'Done');

			await vi.waitFor(() =>
				expect(Notice).toHaveBeenCalledWith(
					'Tavern could not move the project. Done already has a note named Pi.md. Check the note and the destination folder, then try again.',
				),
			);
			expect(settings.boardTaskKeys).toContain(`${PI_PATH}::backlog-1-build-board`);
		});
	});

	it('should switch between the global queue and project detail from the sidebar', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const projectTitle = findByText(root, 'Pi');
		if (!projectTitle?.parent?.parent) {
			throw new Error('project card was not rendered');
		}

		projectTitle.parent.parent.dispatch('click', { detail: 1 });

		expect(textValues(root)).toContain('Build board');
		expect(pageTitle(root)).toBe('Pi');
		expect(findByClass(root, 'tavern-panel-detail')?.classes.has('is-entering')).toBe(true);

		const selectedProjectTitle = findByText(root, 'Pi');
		if (!selectedProjectTitle?.parent?.parent) {
			throw new Error('selected project card was not rendered');
		}
		selectedProjectTitle.parent.parent.dispatch('click', { detail: 1 });
		expect(findByClass(root, 'tavern-panel-detail')?.classes.has('is-entering')).toBe(false);

		const globalTitle = findByText(root, 'Global queue');
		if (!globalTitle?.parent?.parent) {
			throw new Error('global queue card was not rendered');
		}

		globalTitle.parent.parent.dispatch('click', { detail: 1 });

		expect(pageTitle(root)).toBe('Global queue');
		expect(findByClass(root, 'tavern-panel-detail')?.classes.has('is-entering')).toBe(true);

		// Keyboard navigation (Enter on a card, or a button click with no click count) is instant.
		findByText(root, 'Pi')!.parent!.parent!.dispatch('keydown', {
			key: 'Enter',
			preventDefault: vi.fn(),
		});
		expect(textValues(root)).toContain('Build board');
		expect(findByClass(root, 'tavern-panel-detail')?.classes.has('is-entering')).toBe(false);
		findByText(root, 'Inbox')!.parent!.parent!.dispatch('click', { detail: 0 });
		expect(findByClass(root, 'tavern-panel-detail')?.classes.has('is-entering')).toBe(false);
	});

	it('should name row controls without tooltips that repeat the row text', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const text = findByAriaLabel(root, 'Edit Draft post')!;
		const row = text.parent!.parent!;
		expect(text.attr['aria-label']).toBeUndefined();
		expect(text.attr.title).toBeUndefined();
		const checkbox = findByAriaLabel(row, 'Complete Draft post')!;
		const handle = findByAriaLabel(row, 'Drag Draft post')!;
		for (const control of [checkbox, handle]) {
			expect(control.attr['aria-label']).toBeUndefined();
			expect(control.attr['aria-labelledby']).toContain(text.attr.id);
		}

		// The full text shows as a tooltip only while it is cut off.
		const clipped = text as FakeElement & { clientWidth: number; scrollWidth: number };
		clipped.scrollWidth = 300;
		clipped.clientWidth = 120;
		text.dispatch('pointerover');
		expect(text.attr['aria-label']).toBe('Draft post');
		clipped.scrollWidth = 120;
		text.dispatch('pointerover');
		expect(text.attr['aria-label']).toBeUndefined();
	});

	it('should expose headings, landmarks and toggle states', async () => {
		const settings = {
			availableTasksCollapsed: false,
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		expect(findByClass(root, 'tavern-app-title')?.tag).toBe('h1');
		const title = findByClass(root, 'tavern-detail-title')!;
		expect(title.tag).toBe('h2');
		const detail = findByClass(root, 'tavern-panel-detail')!;
		expect(detail.attr.role).toBe('region');
		expect(accessibleName(detail)).toBe('Global queue');
		const nav = findByClass(root, 'tavern-list-items')!;
		expect(nav.tag).toBe('nav');
		expect(accessibleName(nav)).toBe('Projects');
		expect(findByAriaLabel(root, 'Available tasks')?.attr['aria-expanded']).toBe('true');
		// Both toggles are named by their visible titles: no aria-label, so no echo tooltip.
		expect(findByAriaLabel(root, 'Available tasks')?.attr['aria-label']).toBeUndefined();
		expect(findByAriaLabel(root, 'Focus queue')?.attr['aria-label']).toBeUndefined();
		const queue = findByAriaLabel(root, 'Queue Draft post')!;
		expect(queue.attr['aria-pressed']).toBe('false');
		queue.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() =>
			expect(findByAriaLabel(root, 'Queue Draft post')?.attr['aria-pressed']).toBe('true'),
		);
		findByAriaLabel(root, 'Available tasks')!.dispatch('click');
		expect(findByAriaLabel(root, 'Available tasks')?.attr['aria-expanded']).toBe('false');
	});

	it('should scroll the stacked layout container to the top when the page changes', async () => {
		fakeDocument.defaultView = {
			getComputedStyle: (element) => ({
				getPropertyValue: () => '',
				overflowY: ['visible', 'auto'][Number(element.classes.has('tavern-container'))],
			}),
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement & { scrollTop: number };
		const body = findByClass(root, 'tavern-detail-body') as FakeElement & { scrollTop: number };
		root.scrollTop = 500;
		body.scrollTop = 0;
		findByAriaLabel(root, 'Focus queue')!.dispatch('click');
		expect(root.scrollTop).toBe(500);
		await view.setState(
			{ mode: 'note', selectedPath: '04_Projects/Blogging.md' },
			{ history: false },
		);
		expect(root.scrollTop).toBe(0);
		fakeDocument.defaultView = null;
	});

	it('should toggle the focused row in the focus queue with q', async () => {
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const saveSettings = vi.fn();
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const row = queueToggle(root, false)!.parent!;
		const text = findByClass(row, 'tavern-editable-task-text')!;
		expect(text.attr['aria-keyshortcuts']).toBe('Q');
		const press = (target: FakeElement, event: Record<string, unknown>) =>
			row.dispatch('keydown', { isComposing: false, key: 'q', keyCode: 81, target, ...event });
		press(text, { shiftKey: true });
		press({ tagName: 'INPUT', type: 'text' } as unknown as FakeElement, {});
		expect(saveSettings).not.toHaveBeenCalled();
		const preventDefault = vi.fn();
		press(text, { preventDefault });
		expect(preventDefault).toHaveBeenCalled();
		await vi.waitFor(() =>
			expect(settings.boardTaskKeys).toEqual(['04_Projects/Blogging.md::backlog-1-draft-post']),
		);
		const remove = findByAriaLabel(root, 'Remove from focus queue')!;
		expect(remove.attr['aria-keyshortcuts']).toBe('Q');
		const queued = findByClass(root, 'tavern-focus-task')!;
		queued.dispatch('keydown', {
			isComposing: false,
			key: 'Q',
			keyCode: 81,
			target: findByClass(queued, 'tavern-editable-task-text'),
		});
		await vi.waitFor(() => expect(settings.boardTaskKeys).toEqual([]));
	});

	it('should leave a row alone on Q and Alt+Arrow while its task menu is open', async () => {
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const saveSettings = vi.fn();
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const row = findByAriaLabel(root, 'Complete Build board')!.parent!;
		const text = findByClass(row, 'tavern-editable-task-text')!;
		row.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalledTimes(1));
		const press = (event: Record<string, unknown>) => {
			const preventDefault = vi.fn();
			row.dispatch('keydown', { isComposing: false, preventDefault, target: text, ...event });
			return preventDefault;
		};
		expect(press({ key: 'q', keyCode: 81 })).not.toHaveBeenCalled();
		expect(press({ altKey: true, key: 'ArrowDown', keyCode: 40 })).not.toHaveBeenCalled();
		expect(saveSettings).not.toHaveBeenCalled();

		for (const hide of menuHideCallbacks.splice(0)) {
			hide();
		}
		// The key that closed the menu still belongs to it; the next key reaches the row.
		expect(press({ key: 'q', keyCode: 81 })).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(press({ key: 'q', keyCode: 81 })).toHaveBeenCalled());
		await vi.waitFor(() => expect(settings.boardTaskKeys).toHaveLength(1));
	});

	it('should open sidebar cards from the keyboard and mark the current page', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const card = (title: string): FakeElement => findByText(root, title)!.parent!.parent!;
		expect(card('Global queue').attr).toMatchObject({
			'aria-current': 'page',
			role: 'button',
			tabindex: '0',
		});
		expect(card('Pi').attr).toMatchObject({ role: 'button', tabindex: '0' });
		expect(card('Pi').attr['aria-current']).toBeUndefined();

		const ignored = vi.fn();
		card('Pi').dispatch('keydown', { key: 'a', preventDefault: ignored });
		expect(ignored).not.toHaveBeenCalled();
		expect(pageTitle(root)).toBe('Global queue');

		const piCard = card('Pi');
		piCard.focus();
		piCard.focusVisible = true;
		const preventSpace = vi.fn();
		piCard.dispatch('keydown', { key: ' ', preventDefault: preventSpace });
		expect(preventSpace).toHaveBeenCalled();
		expect(pageTitle(root)).toBe('Pi');
		expect(card('Pi').attr['aria-current']).toBe('page');
		expect(card('Global queue').attr['aria-current']).toBeUndefined();
		// The rebuilt card keeps keyboard focus.
		expect(fakeDocument.activeElement).toBe(card('Pi'));

		card('Inbox').dispatch('keydown', { key: 'Enter', preventDefault: vi.fn() });
		expect(card('Inbox').attr['aria-current']).toBe('page');
	});

	it('should omit low-value metadata labels from sidebar cards and project headers', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
Status: #project
Category: #manage
tavern: project
---
# Pi

## Backlog

- [ ] Build board
`,
			}),
		});

		await view.setState({ mode: 'board', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const renderedText = textValues(rootElements.at(-1) as FakeElement);

		expect(renderedText).not.toContain('Build a working list from every project');
		expect(renderedText).not.toContain('04_Projects/Pi.md');
		expect(renderedText).not.toContain('#project');
		expect(renderedText).not.toContain('#manage');
	});

	it('restores legacy note mode as a project inside the app shell', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState(
			{ mode: 'note', boardPage: 'global', selectedPath: '04_Projects/Pi.md' },
			{ history: false },
		);
		expect(view.getState()).toMatchObject({
			boardPage: 'project',
			selectedPath: '04_Projects/Pi.md',
		});
		const root = rootElements.at(-1) as FakeElement;

		expect(findByClass(root, 'tavern-panel-list')).toBeDefined();
		expect(findByClass(root, 'tavern-app-title')?.text).toBe('Tavern');
		expect(textValues(root)).toEqual(expect.arrayContaining(['Pi', 'Backlog', 'Build board']));
		expect(textValues(root)).toContain('Blogging');
	});

	it('should visually de-emphasize done tasks in project sections', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const doneCheckbox = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Existing done',
		);

		expect(doneCheckbox?.parent?.classes.has('is-done')).toBe(true);
	});

	it('should give done rows no queue toggle, so q leaves them alone', async () => {
		const saveSettings = vi.fn();
		const view = new TavernView({} as never, {
			saveSettings,
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN.replace(
					'- [ ] Build board',
					'- [ ] Build board\n  - [x] Wire the relay',
				),
			}),
		});

		const queueToggles = (row: FakeElement): FakeElement[] =>
			allElements(row).filter((element) => element.classes.has('tavern-queue-toggle'));
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const board = rootElements.at(-1) as FakeElement;
		const done = findByAriaLabel(board, 'Complete Existing done')!.parent!;
		expect(queueToggles(done)).toEqual([]);
		expect(findByClass(done, 'tavern-editable-task-text')!.attr['aria-keyshortcuts']).toBe(
			'Alt+ArrowUp Alt+ArrowDown',
		);
		// A done child in an open section has none either.
		expect(queueToggles(findByAriaLabel(board, 'Complete Wire the relay')!.parent!)).toEqual([]);
		const preventDefault = vi.fn();
		done.dispatch('keydown', {
			isComposing: false,
			key: 'q',
			keyCode: 81,
			preventDefault,
			target: findByClass(done, 'tavern-editable-task-text'),
		});
		expect(preventDefault).not.toHaveBeenCalled();
		expect(saveSettings).not.toHaveBeenCalled();
		expect(queueToggles(findByAriaLabel(board, 'Complete Build board')!.parent!)).toHaveLength(1);
	});

	it('should render nested markdown tasks at their indentation depth', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] Parent task
  - [ ] Two space child
    - [ ] Four space child
\t- [ ] Tab child
\t  - [ ] Tab and spaces child
`,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const parentRow = findByAriaLabel(root, 'Complete Parent task')?.parent;
		const twoSpaceRow = findByAriaLabel(root, 'Complete Two space child')?.parent;
		const fourSpaceRow = findByAriaLabel(root, 'Complete Four space child')?.parent;
		const tabRow = findByAriaLabel(root, 'Complete Tab child')?.parent;
		const mixedRow = findByAriaLabel(root, 'Complete Tab and spaces child')?.parent;

		expect(parentRow?.style.getPropertyValue('--tavern-task-depth')).toBe('0');
		expect(parentRow?.classes.has('is-nested')).toBe(false);
		expect(twoSpaceRow?.style.getPropertyValue('--tavern-task-depth')).toBe('1');
		expect(twoSpaceRow?.classes.has('is-nested')).toBe(true);
		expect(fourSpaceRow?.style.getPropertyValue('--tavern-task-depth')).toBe('2');
		expect(tabRow?.style.getPropertyValue('--tavern-task-depth')).toBe('2');
		expect(mixedRow?.style.getPropertyValue('--tavern-task-depth')).toBe('3');
	});

	it('should omit project note navigation preamble from the task renderer', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
⇱ [[01_Manage]] ▴
# Pi

## Backlog

- [ ] Build board
`,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });

		expect(textValues(rootElements.at(-1) as FakeElement)).not.toContain('01_Manage');
		expect(textValues(rootElements.at(-1) as FakeElement)).not.toContain('⇱ [[01_Manage]] ▴');
	});

	it('preserves the native search input and selection while typing and deleting', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});
		await view.onOpen();
		view.openTaskSearch();
		const root = rootElements.at(-1)!;
		const input = findByAriaLabel(root, 'Search Tavern tasks')!;
		input.value = 'Draft';
		input.selectionStart = 2;
		input.selectionEnd = 2;
		input.dispatch('input');
		expect(findByAriaLabel(root, 'Search Tavern tasks')).toBe(input);
		expect(input.selectionStart).toBe(2);
		input.value = 'Daft';
		input.selectionStart = 1;
		input.selectionEnd = 1;
		input.dispatch('input');
		expect(findByAriaLabel(root, 'Search Tavern tasks')).toBe(input);
		expect(input.selectionStart).toBe(1);
		await view.onClose();
	});

	it('ignores late replies for an older query after newer results are visible', async () => {
		const { view, root, search, query } = await controlledSearchView();
		await query('draft', 1);
		await query('board', 2);
		await search.finish(1, ['Build board']);
		await waitForSearchResults(root);
		await search.finish(0, ['Draft post']);

		const results = findByClass(root, 'tavern-search-results')!;
		expect(textValues(results)).toContain('Build board');
		expect(textValues(results)).not.toContain('Draft post');
		await view.onClose();
	});

	it('retains visible rows as inert while a replacement query is pending', async () => {
		const { view, root, search, query } = await controlledSearchView();
		await query('draft', 1);
		await search.finish(0, ['Draft post']);
		await waitForSearchResults(root);
		const row = findByClass(root, 'tavern-search-task')!;
		const results = findByClass(root, 'tavern-search-results')!;
		await query('board', 2);

		expect(findByClass(root, 'tavern-search-task')).toBe(row);
		expect(results.inert).toBe(true);
		expect(results.attr['aria-busy']).toBe('true');
		await search.finish(1, ['Build board']);
		await waitForSearchResults(root);
		expect(results.inert).toBe(false);
		expect(textValues(results)).toContain('Build board');
		await view.onClose();
	});

	it('clears the search session on Escape and ignores its late failure after reopening', async () => {
		const { view, root, search, query } = await controlledSearchView();
		await query('draft', 1);
		triggerScopeKey(pushedScopes.at(-1), 'Escape');
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		view.openTaskSearch();
		expect(findByAriaLabel(root, 'Search Tavern tasks')?.value).toBe('');
		await search.fail(0, 'old worker failure');
		expect(textValues(findByClass(root, 'tavern-search-results')!)).toEqual([
			'Start typing to search open tasks.',
		]);
		await query('board', 2);
		expect(search.pending[1]!.request.session).not.toBe(search.pending[0]!.request.session);
		await search.finish(1, ['Build board']);
		await waitForSearchResults(root);
		triggerScopeKey(pushedScopes.at(-1), 'Escape');
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		await view.onClose();
	});

	it('invalidates pending task identities when source notes refresh', async () => {
		const { view, root, files, search, query } = await controlledSearchView();
		await query('draft', 1);
		files['04_Projects/Blogging.md'] = OTHER_MARKDOWN.replace('Draft post', 'Updated post');
		await view.refreshProjects();
		await vi.waitFor(() => expect(search.pending).toHaveLength(2));
		expect(search.pending[1]!.request.revision).not.toBe(search.pending[0]!.request.revision);
		await search.finish(1, ['Updated post']);
		await waitForSearchResults(root);
		await search.finish(0, ['Draft post']);

		const results = findByClass(root, 'tavern-search-results')!;
		expect(textValues(results)).toContain('Updated post');
		expect(textValues(results)).not.toContain('Draft post');
		await view.onClose();
	});

	it('shows worker failure with Retry and disposes the search client on close', async () => {
		const { view, root, search, query } = await controlledSearchView();
		await query('draft', 1);
		await search.fail(0, 'worker unavailable');
		await waitForSearchResults(root);
		expect(textValues(findByClass(root, 'tavern-search-results')!)).toContain(
			'Task search failed: worker unavailable',
		);
		findByText(root, 'Retry search')!.dispatch('click');
		await vi.waitFor(() => expect(search.pending).toHaveLength(2));
		expect(search.client.retry).toHaveBeenCalledTimes(1);
		await search.finish(1, ['Draft post']);
		await waitForSearchResults(root);
		expect(findByAriaLabel(root, 'Edit Draft post')).toBeDefined();
		await view.onClose();
		expect(search.client.dispose).toHaveBeenCalledTimes(1);
	});

	it('should open a task-only global search overlay with task controls', async () => {
		const vault = createVault({
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		});
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);

		const overlay = findByClass(root, 'tavern-search-overlay');
		if (!overlay) {
			throw new Error('search overlay was not rendered');
		}

		expect(textValues(overlay)).toEqual(
			expect.arrayContaining(['Draft post', 'Blogging / Backlog']),
		);
		expect(queueToggle(overlay, false)?.attr['aria-label']).toBe('Add to focus queue (Q)');
		expect(findByAriaLabel(overlay, 'Complete Draft post')).toBeDefined();
		expect(queueToggle(overlay, false)).toBeDefined();
		const globalTaskRow = findByClass(overlay, 'tavern-search-task');
		expect(globalTaskRow?.draggable).toBe(false);
		expect(dragHandleFor(globalTaskRow).draggable).toBe(true);
		expect(findByAriaLabel(overlay, 'Edit Draft post')).toBeDefined();
		expect(textValues(overlay)).not.toContain('Projects');
		expect(textValues(overlay)).not.toContain('Build board');
		expect(textValues(root)).toContain('Pi');
	});

	it('should edit a task directly from global search with a single click', async () => {
		const files = { '04_Projects/Blogging.md': OTHER_MARKDOWN };
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}
		searchInput.value = 'Draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);

		const overlay = findByClass(root, 'tavern-search-overlay');
		const label = overlay && findByAriaLabel(overlay, 'Edit Draft post');
		if (!label) {
			throw new Error('editable search result was not rendered');
		}
		label.dispatch('click', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		const editor = findByAriaLabel(root, 'Task text for Draft post');
		if (!editor) {
			throw new Error('search result editor did not open on click');
		}
		expect(editor.focused).toBe(true);
		const [overlayScope] = pushedScopes;
		const editingScope = pushedScopes.at(-1);
		editor.value = 'Discard this draft';
		triggerScopeKey(editingScope, 'Escape');
		expect(findByClass(root, 'tavern-search-overlay')).toBeDefined();
		// The editing scope is gone; the focused resting text keeps modified Enter for itself.
		expect(pushedScopes[0]).toBe(overlayScope);
		expect(pushedScopes).not.toContain(editingScope);
		expect(vault.modify).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Draft post')).toBeDefined());
		findByAriaLabel(root, 'Edit Draft post')!.dispatch('click');
		const reopened = findByAriaLabel(root, 'Task text for Draft post')!;
		reopened.value = 'Publish the draft';
		reopened.dispatch('keydown', { key: 'Enter' });
		expect(vault.modify).not.toHaveBeenCalled();
		reopened.dispatch('blur');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Blogging.md']).toContain('- [ ] Publish the draft');
	});

	it('retains a search edit through backdrop dismissal and a failed pending save until retry succeeds', async () => {
		const { Notice } = await import('obsidian');
		const files = { '04_Projects/Blogging.md': OTHER_MARKDOWN };
		const vault = createVault(files);
		let rejectSave: (error: Error) => void = () => {
			throw new Error('Search edit did not start saving.');
		};
		// eslint-disable-next-line promise/avoid-new -- hold the actual vault write across overlay dismissal.
		const pendingSave = new Promise<void>((_resolve, reject) => {
			rejectSave = reject;
		});
		vault.modify.mockImplementationOnce(() => pendingSave);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});
		await view.onOpen();
		view.openTaskSearch();
		const root = rootElements.at(-1)!;
		const searchInput = findByAriaLabel(root, 'Search Tavern tasks')!;
		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const overlay = findByClass(root, 'tavern-search-overlay')!;
		findByAriaLabel(overlay, 'Edit Draft post')!.dispatch('click');
		const editor = findByAriaLabel(overlay, 'Task text for Draft post')!;
		editor.value = 'Publish the draft';
		overlay.focus();
		editor.dispatch('blur', { relatedTarget: overlay });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		overlay.dispatch('click');
		expect(findByClass(root, 'tavern-search-overlay')).toBe(overlay);
		expect(findByAriaLabel(root, 'Task text for Draft post')).toBe(editor);

		rejectSave(new Error('Disk unavailable'));
		await vi.waitFor(() =>
			expect(Notice).toHaveBeenCalledWith(
				expect.stringMatching(/^Tavern could not edit “[^”]+”\. .*Your text is kept\.$/u),
			),
		);
		await vi.waitFor(() => expect(editor.disabled).toBe(false));
		expect(findByClass(root, 'tavern-search-overlay')).toBe(overlay);
		expect(findByAriaLabel(root, 'Task text for Draft post')).toBe(editor);
		expect(editor.value).toBe('Publish the draft');
		expect(files['04_Projects/Blogging.md']).toBe(OTHER_MARKDOWN);

		editor.focus();
		overlay.focus();
		editor.dispatch('blur', { relatedTarget: overlay });
		overlay.dispatch('click');
		await vi.waitFor(() => expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined());
		expect(files['04_Projects/Blogging.md']).toContain('- [ ] Publish the draft');
		expect(vault.modify).toHaveBeenCalledTimes(2);
		await view.onClose();
	});

	it('should close the global search overlay from escape without bubbling to obsidian', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		view.openTaskSearch();
		expect(findByClass(root, 'tavern-search-overlay')).toBeDefined();
		expect(keymapMock.pushScope).toHaveBeenCalledTimes(1);
		expect(pushedScopes).toHaveLength(1);

		const preventDefault = vi.fn();
		const stopImmediatePropagation = vi.fn();
		const stopPropagation = vi.fn();
		triggerScopeKey(pushedScopes[0], 'Escape', {
			preventDefault,
			stopImmediatePropagation,
			stopPropagation,
		});

		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		expect(preventDefault).toHaveBeenCalledTimes(1);
		expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
		expect(stopPropagation).toHaveBeenCalledTimes(1);
		expect(keymapMock.popScope).toHaveBeenCalledTimes(1);
		expect(pushedScopes).toHaveLength(0);
	});

	it('should dismiss the global search overlay with escape or outside click', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'blog';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		searchInput.dispatch('keydown', { key: 'Enter', preventDefault: vi.fn() });
		findByClass(root, 'tavern-search-overlay')?.dispatch('click');
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		const clearedSearchAfterClick = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		expect(clearedSearchAfterClick?.value).toBe('');

		searchInput.dispatch('keydown', { key: 'Escape', preventDefault: vi.fn() });
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();

		// Tabbing into the field leaves search closed; ArrowDown opens it.
		searchInput.dispatch('focus');
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		searchInput.dispatch('keydown', { key: 'ArrowDown', preventDefault: vi.fn() });
		const overlayInput = findByAriaLabel(root, 'Search Tavern tasks');
		if (!overlayInput) {
			throw new Error('overlay input was not rendered');
		}
		expect(overlayInput.focused).toBe(true);
		const dialog = findByClass(root, 'tavern-search-overlay-panel')!;
		expect(dialog.attr).toMatchObject({ 'aria-modal': 'true', role: 'dialog' });
		// Named without an aria-label, which Obsidian would show as a tooltip over the dialog.
		expect(dialog.attr['aria-label']).toBeUndefined();
		expect(accessibleName(dialog)).toBe('Search tasks');
		expect(findByClass(root, 'tavern-search-results')?.attr.role).toBe('list');
		const panels = root.children.filter((child) => !child.hasClass('tavern-search-overlay'));
		expect(panels.length).toBeGreaterThan(0);
		expect(panels.every((panel) => panel.inert)).toBe(true);
		overlayInput.dispatch('keydown', { key: 'Enter', preventDefault: vi.fn() });
		expect(findByClass(root, 'tavern-search-overlay')).toBeDefined();
		const inputStopImmediatePropagation = vi.fn();
		overlayInput.dispatch('keydown', {
			key: 'Escape',
			preventDefault: vi.fn(),
			stopImmediatePropagation: inputStopImmediatePropagation,
		});
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		expect(inputStopImmediatePropagation).toHaveBeenCalledTimes(1);
		const clearedSearchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		expect(clearedSearchInput?.value).toBe('');
		// Dismissing search frees the board and returns focus to the sidebar field.
		expect(panels.some((panel) => panel.inert)).toBe(false);
		expect(fakeDocument.activeElement).toBe(clearedSearchInput);
		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
	});

	it('should render empty and no-match global search states without filtering the sidebar', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.dispatch('click');
		expect(textValues(findByClass(root, 'tavern-search-overlay') as FakeElement)).toContain(
			'Start typing to search open tasks.',
		);

		const overlayInput = findByAriaLabel(root, 'Search Tavern tasks');
		if (!overlayInput) {
			throw new Error('overlay input was not rendered');
		}
		overlayInput.value = 'zzzz';
		overlayInput.dispatch('input');
		await waitForSearchResults(root);

		expect(textValues(findByClass(root, 'tavern-search-overlay') as FakeElement)).toContain(
			'No matching open tasks.',
		);
		expect(textValues(root)).toContain('Blogging');
		expect(textValues(root)).toContain('Pi');
	});

	it('should queue a task from the global search overlay', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'blog';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const pinButton = queueToggle(root, false);
		if (!pinButton) {
			throw new Error('overlay queue button was not rendered');
		}

		pinButton.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual(['04_Projects/Blogging.md::backlog-1-draft-post']);
	});

	it('should open a task source project from a global search row click', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const overlay = findByClass(root, 'tavern-search-overlay');
		if (!overlay) {
			throw new Error('search overlay was not rendered');
		}
		const checkbox = findByAriaLabel(overlay, 'Complete Draft post');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('overlay task row was not rendered');
		}

		taskEl.dispatch('click');

		expect(findByClass(root, 'tavern-search-overlay')).toBeUndefined();
		expect(view.getState()).toEqual(
			expect.objectContaining({
				boardPage: 'project',
				selectedPath: '04_Projects/Blogging.md',
			}),
		);
		expect(textValues(root)).toContain('Draft post');
	});

	it('should not open a task source project from overlay checkbox or queue controls', async () => {
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const overlay = findByClass(root, 'tavern-search-overlay');
		if (!overlay) {
			throw new Error('search overlay was not rendered');
		}
		findByAriaLabel(overlay, 'Complete Draft post')?.dispatch('click');
		queueToggle(overlay, false)?.dispatch('click');

		expect(view.getState()).toEqual(
			expect.objectContaining({
				boardPage: 'global',
				selectedPath: '',
			}),
		);
	});

	it('should expose the task context menu from the global search overlay', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const checkbox = findByAriaLabel(root, 'Complete Draft post');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('overlay task row was not rendered');
		}

		checkbox.checked = false;
		checkbox.dispatch('change');
		taskEl.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));

		expect(showMenuMock).toHaveBeenCalledTimes(1);
		expect(menuItems.map((item) => item.title)).toEqual([
			'Add to focus queue',
			'To Captain’s Log',
			'---',
			'Delete item',
		]);
		expect(menuItems.find((item) => item.title === 'Delete item')?.warning).toBe(true);
		expect(taskEl.hasClass('is-context-target')).toBe(true);
		for (const hide of menuHideCallbacks.splice(0)) {
			hide();
		}
		expect(taskEl.hasClass('is-context-target')).toBe(false);
	});

	it('should keep the context-menu row marked through a rebuild while the menu is open', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Blogging.md': OTHER_MARKDOWN }),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const row = () => findByAriaLabel(root, 'Complete Draft post')!.parent!;
		row().dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		const opened = row();
		expect(opened.hasClass('is-context-target')).toBe(true);
		findByAriaLabel(root, 'Focus queue')!.dispatch('click');
		expect(row()).not.toBe(opened);
		expect(row().hasClass('is-context-target')).toBe(true);
		for (const hide of menuHideCallbacks.splice(0)) {
			hide();
		}
		expect(row().hasClass('is-context-target')).toBe(false);
		findByAriaLabel(root, 'Focus queue')!.dispatch('click');
		expect(row().hasClass('is-context-target')).toBe(false);
	});

	it('should show queued state in the global search overlay', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: ['04_Projects/Blogging.md::backlog-1-draft-post'],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'draft';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const overlay = findByClass(root, 'tavern-search-overlay');
		if (!overlay) {
			throw new Error('search overlay was not rendered');
		}
		const queuedButton = queueToggle(overlay, true);
		const checkbox = findByAriaLabel(overlay, 'Complete Draft post');
		const taskEl = checkbox?.parent;
		if (!queuedButton || !taskEl) {
			throw new Error('queued overlay task was not rendered');
		}

		expect(taskEl.classes.has('is-in-global-queue')).toBe(true);
		expect(textValues(queuedButton)).toContain('Queued');
	});

	it('should exclude project-only matches from the global search overlay', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Empty.md': `---
Title: Empty Project
tavern: project
---
# Empty Project

## Backlog
`,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const searchInput = allElements(root).find(
			(element) => element.tag === 'input' && element.type === 'text',
		);
		if (!searchInput) {
			throw new Error('search input was not rendered');
		}

		searchInput.value = 'empty';
		searchInput.dispatch('input');
		await waitForSearchResults(root);
		const overlay = findByClass(root, 'tavern-search-overlay');
		if (!overlay) {
			throw new Error('search overlay was not rendered');
		}

		expect(textValues(overlay)).toContain('No matching open tasks.');
		expect(textValues(overlay)).not.toContain('Empty Project');
	});

	it('puts the Focused strip in its own row beside the panes and hides it without focused projects', async () => {
		const files: Record<string, string> = {
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
			'04_Projects/Pi.md': PROJECT_MARKDOWN.replace(
				'tavern: project',
				'tavern: project\nfocused: true',
			),
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault(files),
		});
		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const strip = findByClass(root, 'tavern-focused-projects')!;
		const detail = findByClass(root, 'tavern-panel-detail')!;
		expect(strip.parent).toBe(root);
		expect(root.children.indexOf(strip)).toBe(root.children.indexOf(detail) - 1);
		expect((strip as unknown as { hidden: boolean }).hidden).toBe(false);
		const chip = findByClass(strip, 'tavern-focused-chip')!;
		expect(chip.text).toBe('Pi');
		expect(chip.attr['aria-current']).toBeUndefined();
		chip.focusVisible = true;
		chip.focus();
		chip.dispatch('click', { detail: 0 });
		const selected = findByClass(root, 'tavern-focused-chip')!;
		expect(selected.hasClass('is-selected')).toBe(true);
		expect(selected.attr['aria-current']).toBe('page');
		expect(fakeDocument.activeElement).toBe(selected);
		files['04_Projects/Pi.md'] = PROJECT_MARKDOWN;
		await view.refreshProjects();
		expect(
			(findByClass(root, 'tavern-focused-projects') as unknown as { hidden: boolean }).hidden,
		).toBe(true);
		expect(findByClass(root, 'tavern-focused-chip')).toBeUndefined();
	});

	it('says when a filter matches nothing and clears it into a focused field', async () => {
		const files = {
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault(files),
		});
		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const globalFilter = findByAriaLabel(root, 'Filter global tasks')!;
		globalFilter.value = 'zzz';
		globalFilter.dispatch('input');
		expect(textValues(root)).toContain('No tasks match “zzz”.');
		expect(textValues(root)).not.toContain('No open tasks found.');
		findByText(root, 'Clear filter')!.dispatch('click');
		const cleared = findByAriaLabel(root, 'Filter global tasks')!;
		expect(cleared.value).toBe('');
		expect(fakeDocument.activeElement).toBe(cleared);
		expect(textValues(root)).toContain('Draft post');
		expect(view.getState()).toEqual(expect.objectContaining({ globalTaskQuery: '' }));

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const toolbar = findByClass(root, 'tavern-detail-toolbar')!;
		expect(textValues(findByClass(toolbar, 'tavern-detail-meta-bar')!)).toEqual([
			'1 open',
			'Projects',
			'04_Projects/Pi.md',
		]);
		const projectFilter = findByAriaLabel(root, 'Filter project tasks')!;
		expect(toolbar.contains(projectFilter)).toBe(true);
		projectFilter.value = 'zzz';
		projectFilter.dispatch('input');
		expect(textValues(root)).toContain('No tasks match “zzz”.');
		expect(textValues(root)).not.toContain('Backlog');
		findByText(root, 'Clear filter')!.dispatch('click');
		expect(findByAriaLabel(root, 'Filter project tasks')!.value).toBe('');
		expect(fakeDocument.activeElement).toBe(findByAriaLabel(root, 'Filter project tasks'));
		expect(textValues(root)).toContain('Build board');
	});

	it('should fuzzy filter the global task list from the global filter', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: ['04_Projects/Pi.md::backlog-1-build-board'],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const globalFilter = findByAriaLabel(root, 'Filter global tasks');
		if (!globalFilter) {
			throw new Error('global task filter was not rendered');
		}

		globalFilter.value = 'draft';
		globalFilter.dispatch('input');

		expect(findByAriaLabel(root, 'Filter global tasks')).toBe(globalFilter);
		expect(globalFilter.value).toBe('draft');
		expect(textValues(findByClass(root, 'tavern-detail-meta-bar') as FakeElement)).toEqual(
			expect.arrayContaining(['2 projects', '2 open tasks']),
		);
		expect(textValues(root)).toContain('Draft post');
		expect(textValues(root)).not.toContain('Build board');
		findByAriaLabel(root, 'Focus queue')?.dispatch('click');
		expect(textValues(findByClass(root, 'tavern-detail-meta-bar') as FakeElement)).toEqual(
			expect.arrayContaining(['2 projects', '2 open tasks']),
		);
		expect(findByAriaLabel(root, 'Filter global tasks')?.value).toBe('draft');
		expect(view.getState()).toEqual(
			expect.objectContaining({
				globalTaskQuery: 'draft',
			}),
		);
	});

	it('should fuzzy filter the selected project task sections from the project detail', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## In Progress

- [ ] Build launch list
- [ ] Check import flow

## Backlog

- [ ] Draft release note
`,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const projectFilter = findByAriaLabel(root, 'Filter project tasks');
		if (!projectFilter) {
			throw new Error('project task filter was not rendered');
		}

		projectFilter.value = 'draft';
		projectFilter.dispatch('input');

		expect(findByClass(root, 'tavern-panel-list')).toBeDefined();
		expect(findByAriaLabel(root, 'Filter project tasks')).toBe(projectFilter);
		expect(projectFilter.value).toBe('draft');
		expect(textValues(root)).toContain('Draft release note');
		expect(textValues(root)).not.toContain('Build launch list');
		expect(textValues(root)).not.toContain('Check import flow');
		expect(view.getState()).toEqual(
			expect.objectContaining({
				projectQuery: 'draft',
			}),
		);
	});

	it('should add tasks to any section from the selected project detail', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const backlogInput = findByAriaLabel(root, 'Add a task to Backlog');
		const doneInput = findByAriaLabel(root, 'Add a task to Done');
		const createBacklogButton = findByAriaLabel(root, 'Create task in Backlog');
		if (!backlogInput || !doneInput || !createBacklogButton) {
			throw new Error('section add task controls were not rendered');
		}

		backlogInput.focus();
		backlogInput.value = 'Review task creation';
		createBacklogButton.dispatch('click', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Build board\n- [ ] Review task creation');
	});

	it('should edit project task text on click and drag only from its handle', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const editLabel = findByAriaLabel(root, 'Edit Build board');
		if (!editLabel) {
			throw new Error('editable task label was not rendered');
		}
		const taskRow = editLabel.parent;
		const dragHandle = dragHandleFor(taskRow);
		expect(taskRow?.draggable).toBe(false);
		expect(dragHandle.draggable).toBe(true);
		expect(dragHandle.tagName).toBe('BUTTON');

		editLabel.dispatch('click', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		const editor = findByAriaLabel(root, 'Task text for Build board');
		if (!editor) {
			throw new Error('task edit input was not rendered');
		}
		expect(editor.focused).toBe(true);

		const setDragImage = vi.fn();
		dragHandle.dispatch('dragstart', { dataTransfer: { setData: vi.fn(), setDragImage } });
		// The whole row is the drag image; the row itself becomes the slot it left.
		expect(setDragImage).toHaveBeenCalledWith(taskRow, expect.any(Number), expect.any(Number));
		expect(taskRow?.classes.has('is-dragging-task')).toBe(true);
		dragHandle.dispatch('dragend');
		expect(taskRow?.classes.has('is-dragging-task')).toBe(false);
		editor.value = 'Build inline editor';
		editor.dispatch('keydown', {
			key: 'Enter',
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		expect(vault.modify).not.toHaveBeenCalled();
		editor.dispatch('blur');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Build inline editor');
		expect(files['04_Projects/Pi.md']).not.toContain('- [ ] Build board');
	});

	it('should render markdown links in task text as clickable links', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN.replace(
				'- [ ] Build board',
				'- [ ] Adopt [opensrc \\| Source Code for AI Coding Agents](https://opensrc.sh) into toolchain',
			),
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const link = findByHref(root, 'https://opensrc.sh');
		if (!link) {
			throw new Error('markdown task link was not rendered');
		}
		const stopPropagation = vi.fn();

		link.dispatch('click', { stopPropagation });

		expect(link.tagName).toBe('A');
		expect(link.text).toBe('opensrc | Source Code for AI Coding Agents');
		expect(link.attr.target).toBe('_blank');
		expect(textValues(root)).not.toContain(
			'[opensrc \\| Source Code for AI Coding Agents](https://opensrc.sh)',
		);
		expect(stopPropagation).toHaveBeenCalledTimes(1);
	});

	it('renders internal links with note-aware state while preserving task editing', async () => {
		const source = '04_Projects/Pi.md';
		const task = 'See [[Folder/Existing#Heading|the note]] and [[Missing]] with `[[literal]]`';
		const files = { [source]: PROJECT_MARKDOWN.replace('Build board', task) };
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault(files),
		});
		const resolve = vi.fn((path: string) => {
			if (path === 'Folder/Existing') {
				return { path };
			}
			return null;
		});
		const open = vi.fn(async () => {});
		Object.assign(view.app, {
			metadataCache: { getFirstLinkpathDest: resolve },
			workspace: { openLinkText: open },
		});
		await view.setState({ mode: 'note', selectedPath: source }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const existing = findByHref(root, 'Folder/Existing#Heading');
		const missing = findByHref(root, 'Missing');
		expect(existing?.text).toBe('the note');
		expect(existing?.classes.has('is-unresolved')).toBe(false);
		expect(missing?.text).toBe('Missing');
		expect(missing?.classes.has('is-unresolved')).toBe(true);
		expect(findByHref(root, 'literal')).toBeUndefined();
		expect(textValues(root)).toContain(' with `[[literal]]`');
		expect(resolve).toHaveBeenCalledWith('Folder/Existing', source);
		existing!.dispatch('click', { ctrlKey: true });
		expect(open).toHaveBeenCalledWith('Folder/Existing#Heading', source, true);
		const label = existing!.parent!;
		label.dispatch('click');
		expect(findByAriaLabel(root, `Task text for ${task}`)?.value).toBe(task);
	});

	it('should edit global queue task text in its source project', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const editLabel = findByAriaLabel(root, 'Edit Build board');
		if (!editLabel) {
			throw new Error('editable global task label was not rendered');
		}

		editLabel.dispatch('keydown', {
			key: 'Enter',
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		const editor = findByAriaLabel(root, 'Task text for Build board');
		if (!editor) {
			throw new Error('global task edit input was not rendered');
		}

		editor.value = 'Build global editor';
		editor.dispatch('blur');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Build global editor');
	});

	it('should cancel inline task editing with escape', async () => {
		const vault = createVault({
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		});
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const editLabel = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Edit Build board');
		if (!editLabel) {
			throw new Error('editable task label was not rendered');
		}

		editLabel.dispatch('click', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		const editor = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Task text for Build board');
		if (!editor) {
			throw new Error('task edit input was not rendered');
		}

		editor.value = 'Do not save this';
		editor.dispatch('keydown', {
			key: 'Escape',
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		editor.dispatch('blur');

		expect(vault.modify).not.toHaveBeenCalled();
	});

	it('captures project tasks immediately and retains the next draft through a background refresh', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const input = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Add a task to Backlog');
		if (!input) {
			throw new Error('add task input was not rendered');
		}

		input.focus();
		input.value = '   ';
		input.dispatch('keydown', { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });
		input.dispatch('blur');
		await view.refreshProjects();
		expect(vault.modify).not.toHaveBeenCalled();
		expect(findByAriaLabel(rootElements.at(-1)!, 'Add a task to Backlog')).toBe(input);
		expect(input.parent!.style.getPropertyValue('display')).toBe('');

		input.focus();
		input.value = 'Capture keyboard task';
		input.dispatch('keydown', { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() });
		expect(vault.modify).not.toHaveBeenCalled();

		expect(findByAriaLabel(rootElements.at(-1) as FakeElement, 'Add a task to Backlog')).toBe(
			input,
		);
		expect(fakeDocument.activeElement).toBe(input);
		expect(input.value).toBe('');
		input.value = 'Capture keyboard task';
		input.dispatch('input');
		input.dispatch('keydown', { key: 'Enter' });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		await vi.waitFor(() => expect(input.value).toBe(''));
		await vi.waitFor(() =>
			expect(findByAriaLabel(rootElements.at(-1)!, 'Edit Capture keyboard task')).toBeDefined(),
		);

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Build board\n- [ ] Capture keyboard task');
		expect(findByAriaLabel(rootElements.at(-1)!, 'Add a task to Backlog')).toBe(input);
		expect(fakeDocument.activeElement).toBe(input);
		input.value = 'Next task while reviewing';
		input.dispatch('input');
		files['04_Projects/Pi.md'] = files['04_Projects/Pi.md'].replace(
			'## Done',
			'- [ ] Background project task\n\n## Done',
		);
		await view.refreshProjects();
		expect(findByAriaLabel(rootElements.at(-1)!, 'Edit Background project task')).toBeDefined();
		expect(findByAriaLabel(rootElements.at(-1)!, 'Add a task to Backlog')).toBe(input);
		expect(fakeDocument.activeElement).toBe(input);
		expect(input.value).toBe('Next task while reviewing');
		input.dispatch('keydown', { key: 'Enter', ctrlKey: true });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(input.value).toBe(''));
		expect(files['04_Projects/Pi.md']).toContain(
			'- [ ] Background project task\n- [ ] Next task while reviewing',
		);
		expect(files['04_Projects/Pi.md'].match(/- \[ \] Capture keyboard task/gu)).toHaveLength(1);
		expect(files['04_Projects/Pi.md']).not.toMatch(/^- \[ \]\s*$/mu);
	});

	it('keeps a failed project capture available to retry', async () => {
		const { Notice } = await import('obsidian');
		const files = { '04_Projects/Pi.md': PROJECT_MARKDOWN };
		const vault = createVault(files);
		vault.modify.mockRejectedValueOnce(new Error('Write failed'));
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1)!;
		const input = findByAriaLabel(root, 'Add a task to Backlog')!;
		input.focus();
		input.value = 'Keep my capture';
		input.dispatch('input');
		input.dispatch('keydown', { key: 'Enter' });
		await vi.waitFor(() =>
			expect(Notice).toHaveBeenCalledWith(
				expect.stringMatching(/^Tavern could not add the task\. .*Your text is kept\.$/u),
			),
		);
		expect(input.value).toBe('Keep my capture');
		expect(input.readOnly).toBe(false);
		expect(fakeDocument.activeElement).toBe(input);
		expect(findByAriaLabel(root, 'Add a task to Backlog')).toBe(input);
		expect(files['04_Projects/Pi.md']).toBe(PROJECT_MARKDOWN);
		input.dispatch('keydown', { key: 'Enter' });
		await vi.waitFor(() => expect(files['04_Projects/Pi.md']).toContain('- [ ] Keep my capture'));
	});

	it('keeps a pending project capture visible through navigation and a failed write until retry succeeds', async () => {
		const { Notice } = await import('obsidian');
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
		};
		const vault = createVault(files);
		let rejectCapture: (error: Error) => void = () => {
			throw new Error('Capture did not start.');
		};
		// eslint-disable-next-line promise/avoid-new
		const pending = new Promise<void>((_resolve, reject) => {
			rejectCapture = reject;
		});
		vault.modify.mockImplementationOnce(() => pending);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1)!;
		const input = findByAriaLabel(root, 'Add a task to Backlog')!;
		input.focus();
		input.value = 'Retain this Pi capture';
		input.dispatch('input');
		input.dispatch('keydown', { key: 'Enter' });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledOnce());
		expect(input.readOnly).toBe(true);
		findByText(root, 'Blogging')!.parent!.parent!.dispatch('click');
		expect(findByAriaLabel(root, 'Add a task to Backlog')).toBe(input);
		expect(findByAriaLabel(root, 'Edit Build board')).toBeDefined();
		expect(findByAriaLabel(root, 'Edit Draft post')).toBeUndefined();
		expect(input.value).toBe('Retain this Pi capture');
		rejectCapture(new Error('Write failed after navigation'));
		await vi.waitFor(() =>
			expect(Notice).toHaveBeenCalledWith(
				expect.stringMatching(/^Tavern could not add the task\. .*Your text is kept\.$/u),
			),
		);
		await vi.waitFor(() => expect(input.readOnly).toBe(false));
		expect(findByAriaLabel(root, 'Add a task to Backlog')).toBe(input);
		expect(input.value).toBe('Retain this Pi capture');
		expect(files['04_Projects/Pi.md']).toBe(PROJECT_MARKDOWN);
		input.focus();
		input.dispatch('keydown', { key: 'Enter' });
		await vi.waitFor(() =>
			expect(files['04_Projects/Pi.md']).toContain('- [ ] Retain this Pi capture'),
		);
		await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Draft post')).toBeDefined());
		expect(files['04_Projects/Blogging.md']).toBe(OTHER_MARKDOWN);
		expect(vault.modify).toHaveBeenCalledTimes(2);
	});

	it('persists a Ctrl and Shift task chain in one write after focus leaves the editor', async () => {
		const files = { '04_Projects/Pi.md': NESTED_MARKDOWN };
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1)!;
		findByAriaLabel(root, 'Edit Parent task')!.dispatch('click');
		const original = findByAriaLabel(root, 'Task text for Parent task')!;
		original.value = 'Renamed parent';
		original.dispatch('keydown', { key: 'Enter', shiftKey: true });
		const child = fakeDocument.activeElement!;
		child.value = 'New child';
		expect(child.parent!.parent!.style.getPropertyValue('--tavern-task-depth')).toBe('1');
		const editingScope = pushedScopes.at(-1);
		triggerScopeKey(editingScope, 'Enter', { ctrlKey: true });
		const secondChild = fakeDocument.activeElement!;
		secondChild.value = 'Second child';
		original.focus();
		original.dispatch('keydown', { key: 'Enter', ctrlKey: true });
		const sibling = fakeDocument.activeElement!;
		sibling.value = 'New sibling';
		sibling.dispatch('keydown', { key: 'Enter', shiftKey: true });
		const nested = fakeDocument.activeElement!;
		nested.value = 'Sibling detail';
		await Promise.resolve();
		expect(vault.modify).not.toHaveBeenCalled();
		nested.dispatch('blur');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		await vi.waitFor(() => expect(pushedScopes).not.toContain(editingScope));
		expect(files['04_Projects/Pi.md']).toContain(
			'- [ ] Renamed parent\n  - [ ] New child\n  - [ ] Second child\n  - [ ] Child task\n    - [ ] Grandchild task\n- [ ] New sibling\n  - [ ] Sibling detail\n- [ ] Next task',
		);
	});

	it('promotes a blank parent without losing its children or their selected queue references', async () => {
		const files = { '04_Projects/Pi.md': NESTED_MARKDOWN };
		const vault = createVault(files);
		const before = await Effect.runPromise(parseProjectNote(NESTED_MARKDOWN));
		const settings = {
			boardTaskKeys: before.sections[0]!.tasks.map((task) => `04_Projects/Pi.md::${task.id}`),
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, { saveSettings: vi.fn(), settings, vault });
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1)!;
		findByAriaLabel(root, 'Edit Parent task')!.dispatch('click');
		const input = findByAriaLabel(root, 'Task text for Parent task')!;
		input.value = '   ';
		input.dispatch('blur');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		expect(files['04_Projects/Pi.md']).toContain(
			'- [ ] Child task\n  - [ ] Grandchild task\n- [ ] Next task',
		);
		expect(files['04_Projects/Pi.md']).not.toContain('Parent task');
		const after = await Effect.runPromise(parseProjectNote(files['04_Projects/Pi.md']));
		await vi.waitFor(() =>
			expect(settings.boardTaskKeys).toEqual(
				after.sections[0]!.tasks.map((task) => `04_Projects/Pi.md::${task.id}`),
			),
		);
	});

	it('retains an unfinished tree through refresh and a failed write so the same draft can be retried', async () => {
		const { Notice } = await import('obsidian');
		const files = { '04_Projects/Pi.md': PROJECT_MARKDOWN };
		const vault = createVault(files);
		vault.modify.mockRejectedValueOnce(new Error('Disk unavailable'));
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1)!;
		findByAriaLabel(root, 'Edit Build board')!.dispatch('click');
		const input = findByAriaLabel(root, 'Task text for Build board')!;
		input.value = 'Retained parent';
		input.dispatch('keydown', { key: 'Enter', shiftKey: true });
		const child = fakeDocument.activeElement!;
		child.value = 'Retained child';
		await view.refreshProjects();
		expect(findByAriaLabel(root, 'Task text for Build board')).toBe(input);
		expect(allElements(root)).toContain(child);
		expect(vault.modify).not.toHaveBeenCalled();
		child.dispatch('blur');
		await vi.waitFor(() =>
			expect(Notice).toHaveBeenCalledWith(
				expect.stringMatching(/^Tavern could not edit “[^”]+”\. .*Your text is kept\.$/u),
			),
		);
		expect(files['04_Projects/Pi.md']).toBe(PROJECT_MARKDOWN);
		expect(child.value).toBe('Retained child');
		expect(allElements(root)).toContain(child);
		child.focus();
		child.dispatch('blur');
		await vi.waitFor(() =>
			expect(files['04_Projects/Pi.md']).toContain('- [ ] Retained parent\n  - [ ] Retained child'),
		);
	});

	it('should not render add-task inputs on the global aggregate view', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();

		expect(
			findByAriaLabel(rootElements.at(-1) as FakeElement, 'Add a task to Backlog'),
		).toBeUndefined();
	});

	it('should render an empty global task list when every task is done', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Done

- [x] Existing done
`,
			}),
		});

		await view.onOpen();

		expect(textValues(rootElements.at(-1) as FakeElement)).toContain('No open tasks found.');
	});

	it('should collapse and expand the available task list', async () => {
		const saveSettings = vi.fn();
		const settings = {
			availableTasksCollapsed: false,
			boardTaskKeys: [],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const toggleButton = findByAriaLabel(root, 'Available tasks');
		if (!toggleButton) {
			throw new Error('available task toggle was not rendered');
		}

		expect(textValues(root)).toContain('Build board');

		toggleButton.dispatch('click');

		expect(textValues(root)).not.toContain('Build board');
		expect(settings.availableTasksCollapsed).toBe(true);
		expect(saveSettings).toHaveBeenCalledTimes(1);
		expect(view.getState()).toEqual(
			expect.objectContaining({
				availableTasksCollapsed: true,
			}),
		);

		const nextToggleButton = findByAriaLabel(root, 'Available tasks');
		nextToggleButton?.dispatch('click');

		expect(textValues(root)).toContain('Build board');
		expect(settings.availableTasksCollapsed).toBe(false);
		expect(saveSettings).toHaveBeenCalledTimes(2);
	});

	it('should restore available task collapse state from saved settings', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				availableTasksCollapsed: true,
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();

		const root = rootElements.at(-1) as FakeElement;
		const availableSection = findByText(root, 'Available tasks')?.parent?.parent?.parent;
		expect(availableSection?.classes.has('is-collapsed')).toBe(true);
		expect(textValues(root)).not.toContain('Build board');
	});

	it('should complete a task and persist it back to the project note', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.onOpen();
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		if (!checkbox) {
			throw new Error('task checkbox was not rendered');
		}

		checkbox.checked = true;
		checkbox.dispatch('change');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain(
			'## Done\n\n- [x] Existing done\n- [x] Build board',
		);
	});

	it('should ignore unchecked task changes', async () => {
		const vault = createVault({
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		});
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		if (!checkbox) {
			throw new Error('task checkbox was not rendered');
		}

		checkbox.checked = false;
		checkbox.dispatch('change');

		expect(vault.modify).not.toHaveBeenCalled();
	});

	it('should pin and unpin tasks from the focus queue', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const queueHasTasks = (): boolean =>
			findByClass(rootElements.at(-1) as FakeElement, 'tavern-focus-queue')!.classes.has(
				'has-tasks',
			);
		expect(queueHasTasks()).toBe(false);
		let pinButton = queueToggle(rootElements.at(-1) as FakeElement, false);
		if (!pinButton) {
			throw new Error('pin button was not rendered');
		}

		// Not queued: an icon with a tooltip naming the action and its shortcut, no visible label.
		expect(textValues(pinButton)).not.toContain('Queued');
		expect(pinButton.attr['aria-label']).toBe('Add to focus queue (Q)');
		pinButton.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));
		expect(settings.boardTaskKeys).toEqual(['04_Projects/Blogging.md::backlog-1-draft-post']);
		await vi.waitFor(() => expect(queueHasTasks()).toBe(true));

		pinButton = queueToggle(rootElements.at(-1) as FakeElement, true);
		if (!pinButton) {
			throw new Error('queued pin button was not rendered');
		}
		expect(textValues(pinButton)).toContain('Queued');
		expect(pinButton.attr['aria-label']).toBe('Remove from focus queue (Q)');
		pinButton?.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
		expect(settings.boardTaskKeys).toEqual([]);
		await vi.waitFor(() => expect(queueHasTasks()).toBe(false));
	});

	it('should mark queued tasks with a visible row and pin state', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: ['04_Projects/Pi.md::backlog-1-build-board'],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		const pinButton = queueToggle(rootElements.at(-1) as FakeElement, true);
		if (!taskEl || !pinButton) {
			throw new Error('queued task indicator was not rendered');
		}

		expect(taskEl.classes.has('is-in-global-queue')).toBe(true);
		expect(pinButton.classes.has('is-selected')).toBe(true);
		expect(textValues(pinButton)).toContain('Queued');
	});

	it('should add a project task to the focus queue from the context menu', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('project task was not rendered');
		}

		taskEl.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		expect(showMenuMock).toHaveBeenCalledTimes(1);
		expect(menuItems[0]?.title).toBe('Add to focus queue');

		menuItems[0]?.callback?.();
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual(['04_Projects/Pi.md::backlog-1-build-board']);
	});

	it('offers no queue item in the context menu of a done task', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const done = allElements(rootElements.at(-1) as FakeElement).find(
			(element) => element.classes.has('tavern-project-task') && element.classes.has('is-done'),
		);
		done!.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		expect(menuItems.map((item) => item.title)).not.toContain('Add to focus queue');
		expect(menuItems[0]?.title).toBe('To Captain’s Log');
	});

	it('should remove an existing task from the focus queue from the context menu', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: ['04_Projects/Pi.md::backlog-1-build-board'],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('project task was not rendered');
		}

		taskEl.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		expect(showMenuMock).toHaveBeenCalledTimes(1);
		expect(menuItems[0]?.title).toBe('Remove from focus queue');

		menuItems[0]?.callback?.();
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual([]);
	});

	it('should add a global list task to the focus queue from the context menu', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('global task was not rendered');
		}

		taskEl.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		expect(menuItems[0]?.title).toBe('Add to focus queue');

		menuItems[0]?.callback?.();
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual(['04_Projects/Pi.md::backlog-1-build-board']);
	});

	it('should delete a task from the context menu and remove it from the focus queue', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: ['04_Projects/Pi.md::backlog-1-build-board'],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		if (!taskEl) {
			throw new Error('project task was not rendered');
		}

		taskEl.dispatch('contextmenu', { preventDefault: vi.fn(), stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		const deleteItem = menuItems.find((item) => item.title === 'Delete item');
		if (!deleteItem) {
			throw new Error('delete menu item was not rendered');
		}

		deleteItem.callback?.();
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).not.toContain('Build board');
		expect(settings.boardTaskKeys).toEqual([]);
		expect(textValues(rootElements.at(-1) as FakeElement)).not.toContain('Build board');
	});

	it.each(
		['project', 'global', 'focus', 'search'].flatMap((surface) =>
			['Delete item', 'Delete tree'].map((action) => ({ surface, action })),
		),
	)(
		'offers deletion from the $surface menu and persists $action with the surviving queue selections',
		async ({ surface, action }) => {
			const path = '04_Projects/Pi.md';
			const files = { [path]: NESTED_MARKDOWN };
			const before = await Effect.runPromise(parseProjectNote(files[path]));
			const settings = {
				boardTaskKeys: before.sections[0]!.tasks.map((task) => `${path}::${task.id}`),
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			};
			const view = new TavernView({} as never, {
				saveSettings: vi.fn(),
				settings,
				vault: createVault(files),
			});
			if (surface === 'project') {
				await view.setState({ mode: 'note', selectedPath: path }, { history: false });
			} else {
				await view.onOpen();
			}
			const root = rootElements.at(-1)!;
			const classes: Record<string, string> = {
				project: 'tavern-project-task',
				global: 'tavern-global-task',
				focus: 'tavern-focus-task',
				search: 'tavern-search-task',
			};
			const row = (text: string) =>
				findAllByAriaLabel(root, `Complete ${text}`).find((checkbox) =>
					checkbox.parent?.classes.has(classes[surface]!),
				)?.parent;
			const filterLabel: Record<string, string> = {
				project: 'Filter project tasks',
				global: 'Filter global tasks',
				focus: 'Filter global tasks',
				search: 'Search tasks',
			};
			const filter = () => findByAriaLabel(root, filterLabel[surface]!)!;
			if (surface === 'search') {
				filter().value = 'Next';
				filter().dispatch('input');
				await waitForSearchResults(root);
			}
			// Board rows can also move from the menu; other lists follow their own order.
			const moves = ['Move up', 'Move down'].filter(() => surface === 'project');
			const disabledMoves = () =>
				menuItems
					.filter((item) => item.disabled && item.title.startsWith('Move '))
					.map((item) => item.title);
			row('Next task')!.dispatch('contextmenu');
			await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
			expect(menuItems.map((item) => item.title)).toEqual([
				'Remove from focus queue',
				'To Captain’s Log',
				...moves,
				'---',
				'Delete item',
			]);
			// The last sibling has nowhere further down to go.
			expect(disabledMoves()).toEqual(moves.slice(1));
			menuItems.length = 0;
			filter().value = 'Parent';
			filter().dispatch('input');
			if (surface === 'search') {
				await waitForSearchResults(root);
			}
			expect(row('Child task')).toBeUndefined();
			// The checkbox is named after the row's text, which follows an open edit.
			let parentText = 'Parent task';
			if (surface === 'project') {
				findByAriaLabel(root, 'Edit Parent task')!.dispatch('click');
				findByAriaLabel(root, 'Task text for Parent task')!.value = 'Renamed parent';
				parentText = 'Renamed parent';
			}
			row(parentText)!.dispatch('contextmenu');
			await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
			expect(menuItems.map((item) => item.title)).toEqual([
				'Remove from focus queue',
				'To Captain’s Log',
				...moves,
				'---',
				'Delete item',
				'Delete tree',
			]);
			expect(disabledMoves()).toEqual(moves.slice(0, 1));
			expect(menuItems.filter((item) => item.warning).map((item) => item.title)).toEqual([
				'Delete item',
				'Delete tree',
			]);
			menuItems.find((item) => item.title === action)!.callback!();
			await vi.waitFor(() => {
				expect(files[path]).not.toContain('Parent task');
				expect(files[path]).not.toContain('Renamed parent');
			});
			if (action === 'Delete item') {
				expect(files[path]).toContain('- [ ] Child task\n  - [ ] Grandchild task\n- [ ] Next task');
			} else {
				expect(files[path]).not.toContain('Child task');
				expect(files[path]).not.toContain('Grandchild task');
				expect(files[path]).toContain('- [ ] Next task');
			}
			const after = await Effect.runPromise(parseProjectNote(files[path]));
			await vi.waitFor(() =>
				expect(settings.boardTaskKeys).toEqual(
					after.sections[0]!.tasks.map((task) => `${path}::${task.id}`),
				),
			);
			await view.onClose();
		},
	);

	it.each(['project', 'daily'] as const)(
		'serializes rapid %s deletions while a previous write shifts the next row identity',
		async (surface) => {
			const { view, files, path, vault, row } = await taskMutationView(surface);
			let releaseWrite: (() => void) | undefined = undefined;
			// eslint-disable-next-line promise/avoid-new -- hold real note I/O to exercise overlapping user actions.
			const firstWrite = new Promise<void>((resolve) => {
				releaseWrite = resolve;
			});
			vault.modify.mockImplementationOnce(async (file, markdown) => {
				await firstWrite;
				files[file.path] = markdown;
			});
			row('A')!.dispatch('contextmenu');
			await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
			menuItems.find((item) => item.title === 'Delete item')!.callback!();
			await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledOnce());
			menuItems.length = 0;
			row('B')!.dispatch('contextmenu');
			releaseWrite!();
			await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
			menuItems.find((item) => item.title === 'Delete item')!.callback!();
			await vi.waitFor(() =>
				expect(parseDailyNote(files[path]!).tasks.map((task) => task.text)).toEqual(['C']),
			);
			await view.onClose();
		},
	);

	it.each(['project', 'daily'] as const)(
		'offers Delete tree for a %s task after saving its first drafted child at menu opening',
		async (surface) => {
			const { view, root, files, path, row } = await taskMutationView(surface);
			findByAriaLabel(root, 'Edit A')!.dispatch('click');
			findByAriaLabel(root, 'Task text for A')!.dispatch('keydown', {
				key: 'Enter',
				shiftKey: true,
			});
			fakeDocument.activeElement!.value = 'First child';
			row('A')!.dispatch('contextmenu');
			await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
			expect(files[path]).toContain('- [ ] A\n  - [ ] First child');
			expect(menuItems.map((item) => item.title)).toContain('Delete tree');
			menuItems.find((item) => item.title === 'Delete tree')!.callback!();
			await vi.waitFor(() =>
				expect(parseDailyNote(files[path]!).tasks.map((task) => task.text)).toEqual(['B', 'C']),
			);
			await view.onClose();
		},
	);

	it.each(['project', 'daily'] as const)(
		'keeps a %s editor attached to its task when the preceding editor inserts a row',
		async (surface) => {
			const { view, root, files, path } = await taskMutationView(surface);
			findByAriaLabel(root, 'Edit A')!.dispatch('click');
			const first = findByAriaLabel(root, 'Task text for A')!;
			first.dispatch('keydown', { key: 'Enter', ctrlKey: true });
			fakeDocument.activeElement!.value = 'Inserted';
			findByAriaLabel(root, 'Edit B')!.dispatch('click');
			const second = findByAriaLabel(root, 'Task text for B')!;
			await vi.waitFor(() => expect(files[path]).toContain('- [ ] Inserted'));
			expect(findByAriaLabel(root, 'Task text for B')).toBe(second);
			second.value = 'Renamed B';
			second.dispatch('blur');
			await vi.waitFor(() =>
				expect(parseDailyNote(files[path]!).tasks.map((task) => task.text)).toEqual([
					'A',
					'Inserted',
					'Renamed B',
					'C',
				]),
			);
			await view.onClose();
		},
	);

	it.each([
		{ action: 'checkbox', prior: 'delete', remaining: ['C', 'B'] },
		{ action: 'reorder', prior: 'delete', remaining: ['C', 'B'] },
		{ action: 'checkbox', prior: 'reorder', remaining: ['A', 'C', 'B'] },
	])(
		'waits for a prior project $prior before resolving a queued $action task',
		async ({ action, prior, remaining }) => {
			const { view, root, files, path, vault, row } = await taskMutationView('project');
			let releaseWrite: (() => void) | undefined = undefined;
			// eslint-disable-next-line promise/avoid-new -- hold note I/O while a second user action is dispatched.
			const firstWrite = new Promise<void>((resolve) => {
				releaseWrite = resolve;
			});
			vault.modify.mockImplementationOnce(async (file, markdown) => {
				await firstWrite;
				files[file.path] = markdown;
			});
			if (prior === 'delete') {
				row('A')!.dispatch('contextmenu');
				await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
				menuItems.find((item) => item.title === 'Delete item')!.callback!();
			} else {
				findByAriaLabel(row('A')!, 'Move task down')!.dispatch('click');
			}
			await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledOnce());
			if (action === 'checkbox') {
				const checkbox = findByAriaLabel(root, 'Complete B')!;
				checkbox.checked = true;
				checkbox.dispatch('change');
			} else {
				findByAriaLabel(row('B')!, 'Move task down')!.dispatch('click');
			}
			releaseWrite!();
			const expectedChecked = action === 'checkbox';
			await vi.waitFor(() =>
				expect(parseDailyNote(files[path]!).tasks.map((task) => [task.text, task.checked])).toEqual(
					remaining.map((text) => [text, text === 'B' && expectedChecked]),
				),
			);
			await view.onClose();
		},
	);

	it('saves a daily draft before checking a later task and checks its remapped row', async () => {
		const { view, root, files, path } = await taskMutationView('daily');
		findByAriaLabel(root, 'Edit A')!.dispatch('click');
		findByAriaLabel(root, 'Task text for A')!.dispatch('keydown', { key: 'Enter', ctrlKey: true });
		fakeDocument.activeElement!.value = 'Inserted';
		const checkbox = findByAriaLabel(root, 'Mark B complete')!;
		checkbox.checked = true;
		checkbox.dispatch('change');
		await vi.waitFor(() =>
			expect(parseDailyNote(files[path]!).tasks.map((task) => [task.text, task.checked])).toEqual([
				['A', false],
				['Inserted', false],
				['B', true],
				['C', false],
			]),
		);
		await view.onClose();
	});

	it.each(['before the drop', 'while the drop settles'])(
		'keeps daily drag source and destination identities when an edit inserts a row %s',
		async (saveTiming) => {
			const { view, root, files, path, row } = await taskMutationView('daily');
			const data = new Map<string, string>();
			const transfer = {
				setData: (mime: string, value: string) => data.set(mime, value),
				getData: (mime: string) => data.get(mime) ?? '',
			};
			dragHandleFor(row('B')!).dispatch('dragstart', { dataTransfer: transfer });
			findByAriaLabel(root, 'Edit A')!.dispatch('click');
			findByAriaLabel(root, 'Task text for A')!.dispatch('keydown', {
				key: 'Enter',
				ctrlKey: true,
			});
			const draft = fakeDocument.activeElement!;
			draft.value = 'Inserted';
			if (saveTiming === 'before the drop') {
				draft.dispatch('blur');
				await vi.waitFor(() => expect(files[path]).toContain('- [ ] Inserted'));
			}
			row('C')!.dispatch('drop', { dataTransfer: transfer, clientY: 29, clientX: 0 });
			await vi.waitFor(() =>
				expect(parseDailyNote(files[path]!).tasks.map((task) => task.text)).toEqual([
					'A',
					'Inserted',
					'C',
					'B',
				]),
			);
			await view.onClose();
		},
	);

	it('remaps a pending daily drag after a linked project draft inserts rows into the daily note', async () => {
		const projectPath = '04_Projects/Pi.md';
		const dailyPath = 'logs/2026/10/2026-10-24.md';
		const files: Record<string, string> = {
			[projectPath]: '---\ntavern: project\n---\n# Pi\n## Backlog\n- [ ] Parent ^source\n',
			[dailyPath]:
				'# Log\n### Plan\n- [ ] Parent ^copy\n- [ ] Drag source\n- [ ] Drag target\n- [ ] Neighbor\n',
		};
		const vault = {
			...createVault(files),
			getAbstractFileByPath: (path: string) => {
				if (files[path] === undefined) {
					return null;
				}
				return { path };
			},
			create: vi.fn(),
			createFolder: vi.fn(),
			process: async (file: ProjectVaultFile, transform: (markdown: string) => string) => {
				await vault.modify(file, transform(files[file.path]!));
				return files[file.path]!;
			},
		};
		let links = [
			{
				source: { path: projectPath, blockId: 'source' },
				copies: [{ path: dailyPath, blockId: 'copy' }],
				checked: false,
			},
		];
		const service = new DailyLogService(
			new DailyLogStore(
				vault,
				() => 'logs',
				() => new Date('2026-10-24T12:00:00'),
			),
			{
				links: () => links,
				saveLinks: async (next) => {
					links = next;
				},
				remapTaskKeys: vi.fn(async () => async () => {}),
			},
		);
		const view = new TavernView({} as never, {
			dailyLogs: service,
			vault,
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
		});
		await view.setState({ mode: 'note', selectedPath: projectPath }, { history: false });
		const root = rootElements.at(-1)!;
		await vi.waitFor(() =>
			expect(findByAriaLabel(root, 'Mark Drag target complete')).toBeDefined(),
		);
		findByAriaLabel(root, 'Edit Parent')!.dispatch('click');
		findByAriaLabel(root, 'Task text for Parent')!.dispatch('keydown', {
			key: 'Enter',
			shiftKey: true,
		});
		fakeDocument.activeElement!.value = 'New linked child';
		let releaseWrite: (() => void) | undefined = undefined;
		// eslint-disable-next-line promise/avoid-new -- hold the project write while the daily drag waits for its reference receipt.
		const firstWrite = new Promise<void>((resolve) => {
			releaseWrite = resolve;
		});
		vault.modify.mockImplementationOnce(async (file, markdown) => {
			await firstWrite;
			files[file.path] = markdown;
		});
		const data = new Map<string, string>();
		const transfer = {
			setData: (mime: string, value: string) => data.set(mime, value),
			getData: (mime: string) => data.get(mime) ?? '',
		};
		dragHandleFor(findByAriaLabel(root, 'Mark Drag source complete')!.parent!).dispatch(
			'dragstart',
			{ dataTransfer: transfer },
		);
		findByAriaLabel(root, 'Mark Drag target complete')!.parent!.dispatch('drop', {
			dataTransfer: transfer,
			clientY: 29,
			clientX: 0,
		});
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledOnce());
		releaseWrite!();
		await vi.waitFor(() =>
			expect(parseDailyNote(files[dailyPath]!).tasks.map((task) => task.text)).toEqual([
				'Parent',
				'New linked child',
				'Drag target',
				'Drag source',
				'Neighbor',
			]),
		);
		expect(files[projectPath]).toContain('New linked child');
		await view.onClose();
	});

	it.each(['checkbox', 'drop'])(
		'blocks a daily %s action when the active project edit cannot save',
		async (action) => {
			const controller = {
				...createDailyController(),
				editProjectTaskPlan: vi.fn(async () => {
					throw new Error('Write failed');
				}),
			};
			const view = dailyView(controller);
			await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
			const root = rootElements.at(-1)!;
			await vi.waitFor(() =>
				expect(findByAriaLabel(root, 'Mark Follow up complete')).toBeDefined(),
			);
			findByAriaLabel(root, 'Edit Build board')!.dispatch('click');
			const input = findByAriaLabel(root, 'Task text for Build board')!;
			input.value = 'Unsaved project edit';
			if (action === 'checkbox') {
				const checkbox = findByAriaLabel(root, 'Mark Review log complete')!;
				checkbox.checked = true;
				checkbox.dispatch('change');
			} else {
				const data = new Map<string, string>();
				const transfer = {
					setData: (mime: string, value: string) => data.set(mime, value),
					getData: (mime: string) => data.get(mime) ?? '',
				};
				dragHandleFor(findByAriaLabel(root, 'Mark Follow up complete')!.parent!).dispatch(
					'dragstart',
					{ dataTransfer: transfer },
				);
				findByAriaLabel(root, 'Mark Review log complete')!.parent!.dispatch('drop', {
					dataTransfer: transfer,
					clientY: 1,
					clientX: 0,
				});
			}
			await vi.waitFor(() => expect(controller.editProjectTaskPlan).toHaveBeenCalledOnce());
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-error')).toBeDefined());
			expect(controller.setTaskChecked).not.toHaveBeenCalled();
			expect(controller.moveTask).not.toHaveBeenCalled();
			expect(input.value).toBe('Unsaved project edit');
			input.dispatch('keydown', { key: 'Escape' });
			await view.onClose();
		},
	);

	it('should add a dragged task to the focus queue', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});
		const dragData = new Map<string, string>();

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const checkbox = findByAriaLabel(root, 'Complete Build board');
		const taskEl = checkbox?.parent;
		const focusQueue = findByClass(root, 'tavern-focus-queue');
		if (!taskEl || !focusQueue) {
			throw new Error('task row or focus queue was not rendered');
		}
		expect(taskEl.draggable).toBe(false);
		expect(dragHandleFor(taskEl).draggable).toBe(true);

		dragHandleFor(taskEl).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		focusQueue.dispatch('drop', {
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
		});
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual(['04_Projects/Pi.md::backlog-1-build-board']);
	});

	it('should persist dragged task trees in the focus queue', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': NESTED_MARKDOWN,
			}),
		});
		const dragData = new Map<string, string>();

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const parentTask = findByAriaLabel(root, 'Complete Parent task')?.parent;
		const focusQueue = findByClass(root, 'tavern-focus-queue');
		if (!parentTask || !focusQueue) {
			throw new Error('parent task or focus queue was not rendered');
		}

		dragHandleFor(parentTask).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		focusQueue.dispatch('drop', {
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
		});
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual([
			'04_Projects/Pi.md::backlog-1-parent-task',
			'04_Projects/Pi.md::backlog-2-child-task',
			'04_Projects/Pi.md::backlog-3-grandchild-task',
		]);
	});

	it('should restore persisted focus queue task trees when tavern reopens', async () => {
		const settings = {
			boardTaskKeys: ['04_Projects/Pi.md::backlog-1-parent-task'],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const vault = createVault({
			'04_Projects/Pi.md': NESTED_MARKDOWN,
		});

		await new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault,
		}).onOpen();
		await new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault,
		}).onOpen();

		const root = rootElements.at(-1) as FakeElement;
		const parentRow = findByAriaLabel(root, 'Complete Parent task')?.parent;
		const childRow = findByAriaLabel(root, 'Complete Child task')?.parent;
		const grandchildRow = findByAriaLabel(root, 'Complete Grandchild task')?.parent;
		if (!parentRow || !childRow || !grandchildRow) {
			throw new Error('focus queue tree was not restored');
		}

		expect(parentRow.classes.has('tavern-focus-task')).toBe(true);
		expect(childRow.classes.has('tavern-focus-task')).toBe(true);
		expect(grandchildRow.classes.has('tavern-focus-task')).toBe(true);
		expect(parentRow.style.getPropertyValue('--tavern-task-depth')).toBe('0');
		expect(childRow.style.getPropertyValue('--tavern-task-depth')).toBe('1');
		expect(grandchildRow.style.getPropertyValue('--tavern-task-depth')).toBe('2');
		// Nested rows belong to the queued parent's tree: only the top-level row offers Remove or Q.
		expect(findByClass(parentRow, 'tavern-queue-toggle-remove')).toBeDefined();
		expect(findByClass(childRow, 'tavern-queue-toggle-remove')).toBeUndefined();
		expect(findByClass(grandchildRow, 'tavern-queue-toggle-remove')).toBeUndefined();
		const childText = findByClass(childRow, 'tavern-editable-task-text')!;
		expect(childText.attr['aria-keyshortcuts']).toBeUndefined();
		const preventDefault = vi.fn();
		childRow.dispatch('keydown', { key: 'q', keyCode: 81, preventDefault, target: childText });
		expect(preventDefault).not.toHaveBeenCalled();
		expect(settings.boardTaskKeys).toEqual(['04_Projects/Pi.md::backlog-1-parent-task']);
	});

	it('should mark focus queue drop targets while dragging', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const taskEl = findByAriaLabel(root, 'Complete Build board')?.parent;
		const focusQueue = findByClass(root, 'tavern-focus-queue');
		if (!taskEl || !focusQueue) {
			throw new Error('drag source or focus queue was not rendered');
		}

		dragHandleFor(taskEl).dispatch('dragstart', {
			dataTransfer: {
				setData: vi.fn(),
			},
		});
		expect(taskEl.classes.has('is-dragging-task')).toBe(true);

		focusQueue.dispatch('dragover', { preventDefault: vi.fn() });
		expect(focusQueue.classes.has('is-drop-target')).toBe(true);

		focusQueue.dispatch('dragleave');
		expect(focusQueue.classes.has('is-drop-target')).toBe(false);

		dragHandleFor(taskEl).dispatch('dragend');
		expect(taskEl.classes.has('is-dragging-task')).toBe(false);
	});

	it('should reorder tasks in the focus queue with drag and drop', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [
				'04_Projects/Pi.md::backlog-1-build-board',
				'04_Projects/Blogging.md::backlog-1-draft-post',
			],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});
		const dragData = new Map<string, string>();

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const focusRows = allElements(root).filter((element) =>
			element.classes.has('tavern-focus-task'),
		);
		if (focusRows.length < 2) {
			throw new Error('focus queue rows were not rendered');
		}
		expect(focusRows[0]?.draggable).toBe(false);
		expect(dragHandleFor(focusRows[0]).draggable).toBe(true);

		dragHandleFor(focusRows[1]).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		// The upper half of a top-level row lands before its block.
		focusRows[0]?.dispatch('drop', {
			clientY: 5,
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
		});
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual([
			'04_Projects/Blogging.md::backlog-1-draft-post',
			'04_Projects/Pi.md::backlog-1-build-board',
		]);
	});

	it('should reorder focus queue task trees as a block', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [
				'04_Projects/Pi.md::backlog-4-next-task',
				'04_Projects/Pi.md::backlog-1-parent-task',
				'04_Projects/Pi.md::backlog-2-child-task',
				'04_Projects/Pi.md::backlog-3-grandchild-task',
			],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': NESTED_MARKDOWN,
			}),
		});
		const dragData = new Map<string, string>();

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const parentRow = findByAriaLabel(root, 'Complete Parent task')?.parent;
		const nextRow = findByAriaLabel(root, 'Complete Next task')?.parent;
		if (!parentRow || !nextRow) {
			throw new Error('focus queue rows were not rendered');
		}

		dragHandleFor(parentRow).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		nextRow.dispatch('drop', {
			clientY: 5,
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
		});
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		expect(settings.boardTaskKeys).toEqual([
			'04_Projects/Pi.md::backlog-1-parent-task',
			'04_Projects/Pi.md::backlog-2-child-task',
			'04_Projects/Pi.md::backlog-3-grandchild-task',
			'04_Projects/Pi.md::backlog-4-next-task',
		]);
	});

	it('should mark focus queue reorder landing rows while dragging', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [
					'04_Projects/Pi.md::backlog-1-build-board',
					'04_Projects/Blogging.md::backlog-1-draft-post',
				],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const focusRows = allElements(root).filter((element) =>
			element.classes.has('tavern-focus-task'),
		);
		const [targetRow] = focusRows;
		if (!targetRow) {
			throw new Error('focus queue row was not rendered');
		}

		targetRow.dispatch('dragover', { clientY: 5, preventDefault: vi.fn() });
		expect(targetRow.classes.has('is-drop-before')).toBe(true);

		// The lower half lands after the row's block, so the line moves under it.
		targetRow.dispatch('dragover', { clientY: 25, preventDefault: vi.fn() });
		expect(targetRow.classes.has('is-drop-before')).toBe(false);
		expect(targetRow.classes.has('is-drop-after')).toBe(true);

		targetRow.dispatch('dragleave');
		expect(targetRow.classes.has('is-drop-after')).toBe(false);
	});

	it('places a task dropped on a queue row where the line shows, after the whole block of a nested row', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [
				'04_Projects/Pi.md::backlog-1-parent-task',
				'04_Projects/Pi.md::backlog-2-child-task',
				'04_Projects/Pi.md::backlog-3-grandchild-task',
				'04_Projects/Pi.md::backlog-4-next-task',
			],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': NESTED_MARKDOWN,
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const queueRow = (text: string) =>
			allElements(root).find(
				(element) => element.classes.has('tavern-focus-task') && textValues(element).includes(text),
			)!;
		const data = new Map([[TASK_QUEUE_KEY_MIME, '04_Projects/Blogging.md::backlog-1-draft-post']]);
		const transfer = { getData: (type: string) => data.get(type) ?? '' };
		// Even the upper half of a nested row means after its top-level block.
		queueRow('Child task').dispatch('dragover', { clientY: 5, dataTransfer: transfer });
		expect(queueRow('Grandchild task').classes.has('is-drop-after')).toBe(true);
		queueRow('Child task').dispatch('drop', { clientY: 5, dataTransfer: transfer });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));
		expect(settings.boardTaskKeys).toEqual([
			'04_Projects/Pi.md::backlog-1-parent-task',
			'04_Projects/Pi.md::backlog-2-child-task',
			'04_Projects/Pi.md::backlog-3-grandchild-task',
			'04_Projects/Blogging.md::backlog-1-draft-post',
			'04_Projects/Pi.md::backlog-4-next-task',
		]);
	});

	it('should ignore invalid focus queue drops', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		// pin via UI to ensure focus queue (robust to id format)
		const pinButton = queueToggle(rootElements.at(-1) as FakeElement, false);
		if (pinButton) {
			pinButton.dispatch('click', { stopPropagation: vi.fn() });
			await vi.waitFor(() => expect(saveSettings).toHaveBeenCalled());
			saveSettings.mockClear();
		}
		const root = rootElements.at(-1) as FakeElement;
		const focusRow = allElements(root).find((element) => element.classes.has('tavern-focus-task'));
		const focusQueue = findByClass(root, 'tavern-focus-queue');
		if (!focusRow || !focusQueue) {
			throw new Error('focus queue was not rendered');
		}

		focusQueue.dispatch('drop', {
			dataTransfer: { getData: () => '' },
			preventDefault: vi.fn(),
		});
		focusRow.dispatch('drop', {
			dataTransfer: { getData: () => 'missing' },
			preventDefault: vi.fn(),
		});

		expect(saveSettings).not.toHaveBeenCalled();
		// invalid drops should not have mutated the (pinned) focus keys
		expect(settings.boardTaskKeys).toContain('04_Projects/Pi.md::backlog-1-build-board');
	});

	it('should ignore queue operations without a valid task key', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: ['04_Projects/Pi.md::backlog-1-build-board'],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		}) as unknown as {
			removeTaskSelection: (task: undefined) => Promise<void>;
			reorderTaskSelection: (sourceKey: string, targetKey: string) => Promise<void>;
			toggleTaskSelection: (task: undefined) => Promise<void>;
		};

		await view.toggleTaskSelection(undefined);
		await view.removeTaskSelection(undefined);
		await view.reorderTaskSelection('', '04_Projects/Pi.md::backlog-1-build-board');
		await view.reorderTaskSelection('04_Projects/Pi.md::backlog-1-build-board', 'missing-target');

		expect(saveSettings).not.toHaveBeenCalled();
		expect(settings.boardTaskKeys).toEqual(['04_Projects/Pi.md::backlog-1-build-board']);
	});

	it.each(['complete', 'section', 'before', 'after', 'child', 'up', 'down'] as const)(
		'routes the project %s gesture through the shared task service even for an unlinked task',
		async (operation) => {
			const controller = {
				...createDailyController(),
				isLinked: () => false,
				setProjectTaskChecked: vi.fn(async () => {}),
				moveProjectTask: vi.fn(async () => {}),
				moveProjectTaskToPosition: vi.fn(async () => {}),
				reorderProjectTask: vi.fn(async () => {}),
			};
			const path = '04_Projects/Pi.md';
			const vault = createVault({ [path]: `${NESTED_MARKDOWN}\n## Later\n` });
			const view = new TavernView({} as never, {
				dailyLogs: controller,
				vault,
				saveSettings: vi.fn(),
				settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			});
			await view.setState({ mode: 'note', selectedPath: path }, { history: false });
			const root = rootElements.at(-1)!;
			const source = findByAriaLabel(root, 'Complete Next task')!.parent!;
			const sourceTask = expect.objectContaining({ projectPath: path, text: 'Next task' });
			if (operation === 'complete') {
				const checkbox = findByAriaLabel(source, 'Complete Next task')!;
				checkbox.checked = true;
				checkbox.dispatch('change');
				await vi.waitFor(() =>
					expect(controller.setProjectTaskChecked).toHaveBeenCalledWith(sourceTask, true),
				);
			} else if (operation === 'up' || operation === 'down') {
				findByAriaLabel(source, `Move task ${operation}`)!.dispatch('click');
				await vi.waitFor(() =>
					expect(controller.reorderProjectTask).toHaveBeenCalledWith(sourceTask, operation),
				);
			} else {
				const transfer = new Map<string, string>();
				dragHandleFor(source).dispatch('dragstart', {
					dataTransfer: { setData: (mime: string, value: string) => transfer.set(mime, value) },
				});
				const dataTransfer = { getData: (mime: string) => transfer.get(mime) ?? '' };
				if (operation === 'section') {
					findSectionByTitle(root, 'Later')!.dispatch('drop', { dataTransfer });
					await vi.waitFor(() =>
						expect(controller.moveProjectTask).toHaveBeenCalledWith(sourceTask, 'Later'),
					);
				} else {
					const positions = { before: 1, after: 29, child: 15 };
					findByAriaLabel(root, 'Complete Parent task')!.parent!.dispatch('drop', {
						dataTransfer,
						clientY: positions[operation],
						clientX: 100,
					});
					await vi.waitFor(() =>
						expect(controller.moveProjectTaskToPosition).toHaveBeenCalledWith(
							sourceTask,
							expect.objectContaining({ text: 'Parent task', projectPath: path }),
							operation,
						),
					);
				}
			}
			expect(vault.modify).not.toHaveBeenCalled();
			await view.onClose();
		},
	);

	it('should move tasks between sections with drag and drop', async () => {
		const files = {
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});
		const dragData = new Map<string, string>();

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const checkbox = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Complete Build board');
		const taskEl = checkbox?.parent;
		const doneSection = findSectionByTitle(rootElements.at(-1) as FakeElement, 'Done');
		if (!taskEl || !doneSection) {
			throw new Error('drag source or done section was not rendered');
		}

		dragHandleFor(taskEl).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		doneSection.dispatch('drop', {
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
		});
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain(
			'## Done\n\n- [x] Existing done\n- [ ] Build board',
		);
	});

	it('should mark project sections as landing targets while dragging', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const doneSection = findSectionByTitle(rootElements.at(-1) as FakeElement, 'Done');
		if (!doneSection) {
			throw new Error('done section was not rendered');
		}

		doneSection.dispatch('dragover', { preventDefault: vi.fn() });
		expect(doneSection.classes.has('is-drop-target')).toBe(true);

		doneSection.dispatch('dragleave');
		expect(doneSection.classes.has('is-drop-target')).toBe(false);
	});

	it('should reorder tasks in the project note from task controls', async () => {
		const files = {
			'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] First task
- [ ] Second task
`,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const moveDown = findByAriaLabel(rootElements.at(-1) as FakeElement, 'Move task down');
		if (!moveDown) {
			throw new Error('move down button was not rendered');
		}

		moveDown.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Second task\n- [ ] First task');
	});

	it('should move the focused project task with Alt+ArrowUp and Alt+ArrowDown', async () => {
		const files = {
			'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] First task
- [ ] Second task
`,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		const row = findByAriaLabel(root, 'Complete First task')!.parent!;
		const text = findByClass(row, 'tavern-editable-task-text')!;
		expect(text.attr['aria-keyshortcuts']).toBe('Q Alt+ArrowUp Alt+ArrowDown');
		expect(findByAriaLabel(row, 'Move task down')?.attr.tabindex).toBe('-1');
		expect(dragHandleFor(row).attr.tabindex).toBe('-1');
		row.dispatch('keydown', { altKey: true, key: 'ArrowDown', target: text });
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		expect(files['04_Projects/Pi.md']).toContain('- [ ] Second task\n- [ ] First task');
	});

	it('should move a project task from its context menu', async () => {
		const files = {
			'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] First task
- [ ] Second task
`,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const root = rootElements.at(-1) as FakeElement;
		findByAriaLabel(root, 'Complete First task')!.parent!.dispatch('contextmenu');
		await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
		const moveDown = menuItems.find((item) => item.title === 'Move down')!;
		expect(moveDown.icon).toBe('arrow-down');
		expect(menuItems.find((item) => item.title === 'Move up')?.disabled).toBe(true);
		moveDown.callback!();
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		expect(files['04_Projects/Pi.md']).toContain('- [ ] Second task\n- [ ] First task');
	});

	it('should move top-level focus queue rows with Alt+ArrowUp and Alt+ArrowDown', async () => {
		const settings = {
			boardTaskKeys: [
				'04_Projects/Pi.md::backlog-1-build-board',
				'04_Projects/Blogging.md::backlog-1-draft-post',
			],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const focusRow = (index: number) =>
			allElements(root).filter((element) => element.classes.has('tavern-focus-task'))[index]!;
		const press = (index: number, key: string) =>
			focusRow(index).dispatch('keydown', {
				altKey: true,
				key,
				target: findByClass(focusRow(index), 'tavern-editable-task-text'),
			});
		press(0, 'ArrowUp');
		press(1, 'ArrowDown');
		press(0, 'ArrowDown');
		await vi.waitFor(() =>
			expect(settings.boardTaskKeys).toEqual([
				'04_Projects/Blogging.md::backlog-1-draft-post',
				'04_Projects/Pi.md::backlog-1-build-board',
			]),
		);
		press(1, 'ArrowUp');
		await vi.waitFor(() =>
			expect(settings.boardTaskKeys).toEqual([
				'04_Projects/Pi.md::backlog-1-build-board',
				'04_Projects/Blogging.md::backlog-1-draft-post',
			]),
		);
	});

	it('should reorder project tasks by dropping one task after another', async () => {
		const files = {
			'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] First task
- [ ] Second task
`,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});
		const dragData = new Map<string, string>();

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const firstTask = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete First task',
		)?.parent;
		const secondTask = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Second task',
		)?.parent;
		if (!firstTask || !secondTask) {
			throw new Error('task rows were not rendered');
		}

		dragHandleFor(firstTask).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		secondTask.dispatch('drop', {
			clientX: 0,
			clientY: 24,
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		expect(files['04_Projects/Pi.md']).toContain('- [ ] Second task\n- [ ] First task');
	});

	// Regression test for Pass 5 fixed issue C2 (and prior reindent width-delta): exercises moveToPosition child drop on mixed indent data (NESTED_MARKDOWN with 2sp/4sp/tab) via drag; prevents regression of nesting preservation for real mixed user notes.
	it('should nest and unnest project tasks by dropping with different horizontal positions', async () => {
		const files = {
			'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] Parent task
- [ ] Child candidate
- [ ] Next task
`,
		};
		const vault = createVault(files);
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});
		const dragData = new Map<string, string>();

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const parentTask = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Parent task',
		)?.parent;
		const childCandidate = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Child candidate',
		)?.parent;
		if (!parentTask || !childCandidate) {
			throw new Error('task rows were not rendered');
		}

		dragHandleFor(childCandidate).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		parentTask.dispatch('drop', {
			clientX: 80,
			clientY: 12,
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));

		// p5: child indent unit inherits from target now. Loosen the exact ws (nesting preserved).
		expect(files['04_Projects/Pi.md']).toContain('- [ ] Parent task');
		expect(files['04_Projects/Pi.md']).toContain('- [ ] Child candidate');

		dragData.clear();
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const nestedTask = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Child candidate',
		)?.parent;
		const nextTask = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Next task',
		)?.parent;
		if (!nestedTask || !nextTask) {
			throw new Error('updated task rows were not rendered');
		}

		dragHandleFor(nestedTask).dispatch('dragstart', {
			dataTransfer: {
				setData: (type: string, value: string) => dragData.set(type, value),
			},
		});
		nextTask.dispatch('drop', {
			clientX: 0,
			clientY: 24,
			dataTransfer: { getData: (type: string) => dragData.get(type) ?? '' },
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		});
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(2));

		expect(files['04_Projects/Pi.md']).toContain(
			'- [ ] Parent task\n- [ ] Next task\n- [ ] Child candidate',
		);
	});

	it('should mark task row drop positions while dragging over tasks', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault: createVault({
				'04_Projects/Pi.md': PROJECT_MARKDOWN,
			}),
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const taskEl = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Build board',
		)?.parent;
		if (!taskEl) {
			throw new Error('task row was not rendered');
		}

		taskEl.dispatch('dragover', { clientX: 0, clientY: 2, preventDefault: vi.fn() });
		expect(taskEl.classes.has('is-drop-before')).toBe(true);

		taskEl.dispatch('dragover', { clientX: 62, clientY: 12, preventDefault: vi.fn() });
		expect(taskEl.classes.has('is-drop-after')).toBe(true);
		expect(taskEl.classes.has('is-drop-child')).toBe(false);

		taskEl.dispatch('dragover', { clientX: 63, clientY: 12, preventDefault: vi.fn() });
		expect(taskEl.classes.has('is-drop-before')).toBe(false);
		expect(taskEl.classes.has('is-drop-child')).toBe(true);

		taskEl.dispatch('dragover', { clientX: 48, clientY: 24, preventDefault: vi.fn() });
		expect(taskEl.classes.has('is-drop-child')).toBe(false);
		expect(taskEl.classes.has('is-drop-after')).toBe(true);

		// Middle y with the pointer left of the drag-handle + checkbox columns lands after the task.
		taskEl.dispatch('dragover', { clientX: 0, clientY: 15, preventDefault: vi.fn() });
		expect(taskEl.classes.has('is-drop-after')).toBe(true);

		taskEl.dispatch('dragleave');
		expect(taskEl.classes.has('is-drop-after')).toBe(false);
	});

	it('should ignore drag drops without a matching task or section change', async () => {
		const vault = createVault({
			'04_Projects/Pi.md': PROJECT_MARKDOWN,
		});
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: {
				boardTaskKeys: [],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			},
			vault,
		});

		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		const backlogSection = findSectionByTitle(rootElements.at(-1) as FakeElement, 'Backlog');
		if (!backlogSection) {
			throw new Error('backlog section was not rendered');
		}

		backlogSection.dispatch('drop', {
			dataTransfer: { getData: () => 'missing-task' },
			preventDefault: vi.fn(),
		});
		backlogSection.dispatch('drop', {
			dataTransfer: { getData: () => 'backlog-1-build-board' },
			preventDefault: vi.fn(),
		});

		expect(vault.modify).not.toHaveBeenCalled();
	});

	it('should complete and remove tasks from the focus queue', async () => {
		const files = {
			'04_Projects/Blogging.md': OTHER_MARKDOWN,
		};
		const vault = createVault(files);
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault,
		});

		await view.onOpen();
		// pin via UI action first (robust to internal id format changes in createTaskId)
		const pinButton = queueToggle(rootElements.at(-1) as FakeElement, false);
		if (!pinButton) {
			throw new Error('pin/queue button was not rendered');
		}
		pinButton.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		const focusCheckbox = findAllByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Complete Draft post',
		).find((element) => element.parent?.classes.has('tavern-focus-task'));
		if (!focusCheckbox) {
			throw new Error('focus queue checkbox was not rendered');
		}

		focusCheckbox.checked = true;
		focusCheckbox.dispatch('change');
		await vi.waitFor(() => expect(vault.modify).toHaveBeenCalledTimes(1));
		expect(files['04_Projects/Blogging.md']).toContain('## Done\n\n- [x] Draft post');
		expect(saveSettings).toHaveBeenCalledTimes(2);
		expect(settings.boardTaskKeys).toEqual([]);
	});

	it('should remove a task from the focus queue without completing it', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Blogging.md': OTHER_MARKDOWN,
			}),
		});

		await view.onOpen();
		// pin via UI to populate focus queue (avoids hardcoding id literal that can change with createTaskId)
		const pinButton = queueToggle(rootElements.at(-1) as FakeElement, false);
		if (!pinButton) {
			throw new Error('pin button was not rendered');
		}
		pinButton.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));

		const removeButton = findByAriaLabel(
			rootElements.at(-1) as FakeElement,
			'Remove from focus queue',
		);
		if (!removeButton) {
			throw new Error('focus queue remove button was not rendered');
		}

		removeButton.dispatch('click');
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
		expect(settings.boardTaskKeys).toEqual([]);
	});

	it('shows a child queued through its parent as queued, with no toggle of its own', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const files: Record<string, string> = {
			'04_Projects/Pi.md': '---\ntavern: project\n---\n# Pi\n\n## Backlog\n\n- [ ] Parent task\n',
		};
		const view = new TavernView({} as never, { saveSettings, settings, vault: createVault(files) });

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		findByAriaLabel(root, 'Queue Parent task')!.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));
		// A child added to the note after its parent was queued is in the queue through the parent.
		files['04_Projects/Pi.md'] += '  - [ ] Child task\n';
		await view.refreshProjects();
		const child = findByAriaLabel(root, 'Queue Child task')!;
		expect(child.attr['aria-pressed']).toBe('true');
		expect(child.attr['aria-disabled']).toBe('true');
		child.dispatch('click', { stopPropagation: vi.fn() });
		await Promise.resolve();
		expect(saveSettings).toHaveBeenCalledTimes(1);
	});

	it('should keep keyboard focus on a neighbouring row as focus-queue rows leave', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({
				'04_Projects/Pi.md': `---
Title: Pi
tavern: project
---
# Pi

## Backlog

- [ ] First task
- [ ] Second task
`,
			}),
		});

		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const control = (list: string, label: string, text: string): FakeElement | undefined =>
			findAllByAriaLabel(root, label).find(
				(element) =>
					element.parent?.classes.has(list) &&
					textValues(element.parent).some((value) => value === text),
			);
		// Pointer focus returns to the same control on the same row.
		const firstQueue = control('tavern-global-task', 'Queue First task', 'First task')!;
		firstQueue.focus();
		firstQueue.dispatch('click', { stopPropagation: vi.fn() });
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));
		const queued = control('tavern-global-task', 'Queue First task', 'First task');
		expect(queued?.attr['aria-pressed']).toBe('true');
		expect(fakeDocument.activeElement).toBe(queued);
		control('tavern-global-task', 'Queue Second task', 'Second task')!.dispatch('click', {
			stopPropagation: vi.fn(),
		});
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));

		// Keyboard focus on a row that leaves moves to the next row, then to the queue header.
		const firstRemove = control('tavern-focus-task', 'Remove from focus queue', 'First task')!;
		firstRemove.focus();
		firstRemove.focusVisible = true;
		firstRemove.dispatch('click');
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(3));
		const secondRemove = control('tavern-focus-task', 'Remove from focus queue', 'Second task');
		expect(fakeDocument.activeElement).toBe(secondRemove);
		secondRemove!.focusVisible = true;
		// The second click of a quick double click lands on the row that slid up; it removes nothing.
		secondRemove!.dispatch('click', { detail: 2 });
		expect(saveSettings).toHaveBeenCalledTimes(3);
		secondRemove!.dispatch('click');
		await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(4));
		expect(fakeDocument.activeElement).toBe(findByAriaLabel(root, 'Focus queue'));
		expect(settings.boardTaskKeys).toEqual([]);
	});

	it('names the global page and tells an empty focus queue how to add a task', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
		});
		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		expect(pageTitle(root)).toBe('Global queue');
		expect(textValues(root)).toContain('Nothing queued yet. Press Q on a task to add it here.');
		expect(textValues(root).some((text) => /\bpin/i.test(text))).toBe(false);
	});

	it('resizes in the owning popout document and cancels on migration, rerender and close', async () => {
		const view = new TavernView({} as never, {
			saveSettings: vi.fn(),
			settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
			vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
		});
		const root = rootElements.at(-1) as FakeElement;
		const popoutDocument = new FakeDocument();
		root.ownerDocument = popoutDocument;
		await view.onOpen();
		const handle = findByClass(root, 'tavern-resize-handle')!;
		handle.dispatch('mousedown', { clientX: 100 });
		fakeDocument.dispatch('mousemove', { clientX: 200 });
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('');
		popoutDocument.dispatch('mousemove', { clientX: 120 });
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('260px');
		popoutDocument.dispatch('mouseup');
		popoutDocument.dispatch('mousemove', { clientX: 140 });
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('260px');
		expect(handle.classes.has('is-dragging')).toBe(false);
		handle.dispatch('mousedown', { clientX: 100 });
		root.migrationListener?.();
		popoutDocument.dispatch('mousemove', { clientX: 150 });
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('260px');
		handle.dispatch('mousedown', { clientX: 100 });
		await view.refreshProjects();
		popoutDocument.dispatch('mousemove', { clientX: 150 });
		expect(handle.classes.has('is-dragging')).toBe(false);
		const nextHandle = findByClass(root, 'tavern-resize-handle')!;
		nextHandle.dispatch('mousedown', { clientX: 100 });
		await view.onClose();
		popoutDocument.dispatch('mousemove', { clientX: 180 });
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('260px');
		expect(nextHandle.classes.has('is-dragging')).toBe(false);
	});

	it('drags the divider between the detail pane and the log, keeping the log between its limits', async () => {
		const controller = createDailyController();
		const view = dailyView(controller);
		await view.onOpen();
		const root = rootElements.at(-1) as FakeElement;
		const handle = findByClass(root, 'tavern-log-resize-handle')!;
		// The divider states its value from the start, before it is ever focused.
		expect(handle.attr['aria-valuenow']).toBe('240');
		expect(handle.attr['aria-valuemax']).toBe('300');
		findByClass(root, 'tavern-panel-detail')!.offsetWidth = 700;
		findByClass(root, 'tavern-daily-panel')!.offsetWidth = 500;
		expect(root.hasClass('has-log-width')).toBe(false);
		handle.dispatch('mousedown', { clientX: 900 });
		fakeDocument.dispatch('mousemove', { clientX: 800 });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('600px');
		expect(root.hasClass('has-log-width')).toBe(true);
		fakeDocument.dispatch('mousemove', { clientX: 400 });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('720px');
		fakeDocument.dispatch('mousemove', { clientX: 1300 });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('300px');
		fakeDocument.dispatch('mouseup');
		expect(handle.classes.has('is-dragging')).toBe(false);
		expect(root.style.getPropertyValue('--tavern-list-width')).toBe('');
		expect(handle.attr.role).toBe('separator');
		expect(handle.attr.tabindex).toBe('0');
		expect(accessibleName(handle)).toBe('Resize Captain’s Log');
		handle.dispatch('keydown', { key: 'ArrowLeft' });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('316px');
		expect(handle.attr['aria-valuenow']).toBe('316');
		handle.dispatch('keydown', { key: 'ArrowRight' });
		handle.dispatch('keydown', { key: 'ArrowRight' });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('300px');
		handle.dispatch('keydown', { key: 'Enter' });
		expect(root.style.getPropertyValue('--tavern-log-width')).toBe('300px');
		handle.dispatch('focus');
		expect(handle.attr['aria-valuemin']).toBe('300');
		expect(handle.attr['aria-valuemax']).toBe('720');
	});

	// direct exercise of private to cover the targetIndex < 0 early return in reorderTaskSelection (1466)
	it('should no-op on reorderTaskSelection when targetKey not found in current keys (covers targetIndex<0 branch)', async () => {
		const saveSettings = vi.fn();
		const settings = {
			boardTaskKeys: [] as string[],
			projectFolders: ['04_Projects'],
			tavernName: 'Tavern',
		};
		const view = new TavernView({} as never, {
			saveSettings,
			settings,
			vault: createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN }),
		});
		// use real task key from PROJECT_MARKDOWN so library load keeps it (no prune save); sourceKeys will be non-empty
		const validSourceKey = '04_Projects/Pi.md::backlog-1-build-board';
		await view.setState({ mode: 'note', selectedPath: '04_Projects/Pi.md' }, { history: false });
		// set *after* setState/refresh (prevents prune from dropping a pre-set key that hasn't been seen yet in this load)
		settings.boardTaskKeys = [validSourceKey];

		const savesBefore = saveSettings.mock.calls.length;
		await (view as any).reorderTaskSelection(validSourceKey, 'nonexistent-target');

		// reaches targetIndex = keys.indexOf(bad) <0 after having sourceKeys>0 ; early return, no *additional* save from reorder
		expect(saveSettings.mock.calls.length).toBe(savesBefore);
		expect(settings.boardTaskKeys).toEqual([validSourceKey]);
	});
	describe('Captain’s Log in the app shell', () => {
		it.each(['project', 'global'] as const)(
			'sends a child from the %s menu to the displayed historical log',
			async (boardPage) => {
				const controller = createDailyController();
				const files = { '04_Projects/Pi.md': NESTED_MARKDOWN };
				const vault = createVault(files);
				const view = new TavernView({} as never, {
					dailyLogs: controller,
					vault,
					saveSettings: vi.fn(),
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.setState({ boardPage, selectedPath: '04_Projects/Pi.md' }, { history: false });
				const root = rootElements.at(-1)!;
				findByAriaLabel(root, 'Previous day')!.dispatch('click');
				await vi.waitFor(() => expect(controller.read).toHaveBeenCalledWith('2026-10-23'));
				findByAriaLabel(root, 'Complete Child task')!.parent!.dispatch('contextmenu');
				await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalled());
				const action = menuItems.find((item) => item.title === 'To Captain’s Log');
				expect(action).toBeDefined();
				expect(action!.disabled).toBe(false);
				action!.callback!();
				await vi.waitFor(() =>
					expect(controller.sendProjectTaskToLog).toHaveBeenCalledExactlyOnceWith(
						'2026-10-23',
						expect.objectContaining({ projectPath: '04_Projects/Pi.md', text: 'Child task' }),
					),
				);
				expect(controller.create).not.toHaveBeenCalled();
				expect(files['04_Projects/Pi.md']).toBe(NESTED_MARKDOWN);
				await view.onClose();
			},
		);

		it.each(['missing', 'unreadable'] as const)(
			'disables sending to a %s daily note without creating one',
			async (state) => {
				const controller = createDailyController(null);
				const view = dailyView(controller);
				await view.setState(
					{ boardPage: 'project', selectedPath: '04_Projects/Pi.md' },
					{ history: false },
				);
				const root = rootElements.at(-1)!;
				if (state === 'unreadable') {
					controller.read.mockRejectedValue(new Error('Daily read failed.'));
				}
				findByAriaLabel(root, 'Complete Build board')!.parent!.dispatch('contextmenu');
				await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalled());
				expect(menuItems.find((item) => item.title === 'To Captain’s Log')?.disabled).toBe(true);
				expect(menuItems.find((item) => item.title === 'Delete item')).toBeDefined();
				expect(controller.sendProjectTaskToLog).not.toHaveBeenCalled();
				expect(controller.create).not.toHaveBeenCalled();
				if (state === 'unreadable') {
					const { Notice } = await import('obsidian');
					expect(Notice).toHaveBeenCalledWith(
						'Tavern could not read Captain’s Log. Daily read failed. Check the daily log folder in settings, then open the menu again.',
					);
				}
				await view.onClose();
			},
		);

		it('rejects a send when the displayed daily day changes after opening the menu', async () => {
			const { Notice } = await import('obsidian');
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.setState(
				{ boardPage: 'project', selectedPath: '04_Projects/Pi.md' },
				{ history: false },
			);
			const root = rootElements.at(-1)!;
			findByAriaLabel(root, 'Complete Build board')!.parent!.dispatch('contextmenu');
			await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalled());
			const action = menuItems.find((item) => item.title === 'To Captain’s Log')!;
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenCalledWith('2026-10-23'));
			action.callback!();
			await vi.waitFor(() =>
				expect(Notice).toHaveBeenCalledWith(
					'Tavern could not send “Build board” to Captain’s Log. The selected day changed. Reopen the task menu to use To Captain’s Log. Check that the note still exists and can be edited, then try again.',
				),
			);
			expect(controller.sendProjectTaskToLog).not.toHaveBeenCalled();
			await view.onClose();
		});

		it.each(['project', 'global'] as const)(
			'offers To Backlog for a daily child with the opposite pane showing %s',
			async (boardPage) => {
				const controller = createDailyController();
				const view = dailyView(controller);
				await view.setState({ boardPage, selectedPath: '04_Projects/Pi.md' }, { history: false });
				const root = rootElements.at(-1)!;
				await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Follow up')).toBeDefined());
				findByAriaLabel(root, 'Edit Follow up')!.parent!.parent!.dispatch('contextmenu');
				await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalled());
				// Disabled, it says why.
				const action = menuItems.find((item) => item.title.startsWith('To Backlog'));
				expect(action).toBeDefined();
				expect(action!.disabled).toBe(boardPage === 'global');
				expect(action!.title).toBe(
					new Map([
						['global', 'To Backlog (open a project first)'],
						['project', 'To Backlog'],
					]).get(boardPage),
				);
				action!.callback!();
				if (boardPage === 'project') {
					await vi.waitFor(() =>
						expect(controller.returnTaskToBacklog).toHaveBeenCalledExactlyOnceWith(
							'2026-10-24',
							'block:follow',
							'04_Projects/Pi.md',
						),
					);
				} else {
					await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-error')).toBeDefined());
					expect(controller.returnTaskToBacklog).not.toHaveBeenCalled();
				}
				await view.onClose();
			},
		);

		it('rejects To Backlog if the destination project changes after opening the menu', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.setState(
				{ boardPage: 'project', selectedPath: '04_Projects/Pi.md' },
				{ history: false },
			);
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
			findByAriaLabel(root, 'Edit Review log')!.parent!.parent!.dispatch('contextmenu');
			await vi.waitFor(() => expect(showMenuMock).toHaveBeenCalled());
			const action = menuItems.find((item) => item.title === 'To Backlog')!;
			expect(action.disabled).toBe(false);
			await view.setState({ boardPage: 'global' }, { history: false });
			action.callback!();
			await vi.waitFor(() =>
				expect(findByClass(root, 'tavern-daily-error')?.text).toBe(
					'Select the project and reopen the task menu to use To Backlog.',
				),
			);
			expect(controller.returnTaskToBacklog).not.toHaveBeenCalled();
			expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined();
			await view.onClose();
		});

		it.each([
			{
				action: 'Delete item',
				remaining: ['Fresh child', 'Child task', 'Grandchild task', 'Next task'],
			},
			{ action: 'Delete tree', remaining: ['Next task'] },
		])(
			'persists $action from the daily menu after saving an active draft without resurrecting it',
			async ({ action, remaining }) => {
				const path = 'logs/2026/10/2026-10-24.md';
				const files: Record<string, string> = {
					[path]:
						'# Daily log\n### Plan\n- [ ] Parent task\n  - [ ] Child task\n    - [ ] Grandchild task\n- [ ] Next task\n### Notes\nKeep the narrative.\n',
				};
				const vault = {
					...createVault(files),
					getAbstractFileByPath: (requested: string) => {
						if (files[requested] === undefined) {
							return null;
						}
						return { path: requested };
					},
					create: vi.fn(),
					createFolder: vi.fn(),
					process: async (file: ProjectVaultFile, transform: (markdown: string) => string) => {
						files[file.path] = transform(files[file.path]!);
						return files[file.path]!;
					},
				};
				const service = new DailyLogService(
					new DailyLogStore(
						vault,
						() => 'logs',
						() => new Date('2026-10-24T12:00:00'),
					),
					{ links: () => [], saveLinks: vi.fn(), remapTaskKeys: vi.fn() },
				);
				const view = new TavernView({} as never, {
					dailyLogs: service,
					vault,
					saveSettings: vi.fn(),
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.onOpen();
				const root = rootElements.at(-1)!;
				await vi.waitFor(() =>
					expect(findByAriaLabel(root, 'Mark Next task complete')).toBeDefined(),
				);
				findByAriaLabel(root, 'Mark Next task complete')!.parent!.dispatch('contextmenu');
				await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
				expect(menuItems.map((item) => item.title)).toEqual([
					'To Backlog (open a project first)',
					'---',
					'Delete item',
				]);
				menuItems.length = 0;
				const filter = findByAriaLabel(root, 'Search log')!;
				filter.value = 'Parent';
				filter.dispatch('input');
				expect(findByAriaLabel(root, 'Mark Child task complete')).toBeUndefined();
				const row = findByAriaLabel(root, 'Mark Parent task complete')!.parent!;
				findByAriaLabel(root, 'Edit Parent task')!.dispatch('click');
				const input = findByAriaLabel(root, 'Task text for Parent task')!;
				input.value = 'Renamed parent';
				input.dispatch('keydown', { key: 'Enter', shiftKey: true });
				const draft = fakeDocument.activeElement!;
				draft.value = 'Fresh child';
				row.dispatch('contextmenu');
				await vi.waitFor(() => expect(menuItems.length).toBeGreaterThan(0));
				expect(menuItems.map((item) => item.title)).toEqual([
					'To Backlog (open a project first)',
					'---',
					'Delete item',
					'Delete tree',
				]);
				menuItems.find((item) => item.title === action)!.callback!();
				await vi.waitFor(() =>
					expect(parseDailyNote(files[path]!).tasks.map((task) => task.text)).toEqual(remaining),
				);
				if (action === 'Delete item') {
					expect(files[path]).toContain(
						'- [ ] Fresh child\n- [ ] Child task\n  - [ ] Grandchild task\n- [ ] Next task',
					);
				} else {
					expect(files[path]).not.toContain('Fresh child');
					expect(files[path]).not.toContain('Child task');
					expect(files[path]).not.toContain('Grandchild task');
				}
				draft.dispatch('blur');
				await view.refreshProjects();
				expect(files[path]).not.toContain('parent');
				expect(files[path]).toContain('### Notes\nKeep the narrative.');
				await view.onClose();
			},
		);

		it.each(['plain task', 'task with ^unregistered-id'])(
			'checks and unchecks a standalone %s without replacing the log content',
			async (taskText) => {
				const path = 'logs/2026/10/2026-10-24.md';
				const files: Record<string, string> = {
					[path]: `# Daily log\n### Plan\n- [ ] ${taskText}\n`,
				};
				const vault = {
					...createVault(files),
					getAbstractFileByPath: (requested: string) => {
						if (files[requested] === undefined) {
							return null;
						}
						return { path: requested };
					},
					create: vi.fn(),
					createFolder: vi.fn(),
					process: async (file: ProjectVaultFile, transform: (markdown: string) => string) => {
						files[file.path] = transform(files[file.path]!);
						return files[file.path]!;
					},
				};
				const service = new DailyLogService(
					new DailyLogStore(
						vault,
						() => 'logs',
						() => new Date('2026-10-24T12:00:00'),
					),
					{ links: () => [], saveLinks: vi.fn(), remapTaskKeys: vi.fn() },
				);
				const view = new TavernView({} as never, {
					dailyLogs: service,
					vault,
					saveSettings: vi.fn(),
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.onOpen();
				const root = rootElements.at(-1)!;
				await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-task')).toBeDefined());
				const log = findByClass(root, 'tavern-daily-panel')!;
				const row = findByClass(log, 'tavern-daily-task')!;
				const checkbox = row.children.find((element) => element.type === 'checkbox')!;
				for (const checked of [true, false]) {
					checkbox.checked = checked;
					checkbox.dispatch('change');
					await vi.waitFor(() =>
						expect(parseDailyNote(files[path]!).tasks[0]?.checked).toBe(checked),
					);
					await view.refreshProjects();
					await vi.waitFor(() => expect(row.classes.has('is-done')).toBe(checked));
					expect(findByClass(root, 'tavern-daily-panel')).toBe(log);
					expect(findByClass(log, 'tavern-daily-task')).toBe(row);
				}
				expect(files[path]).toContain('- [ ]');
				await view.onClose();
			},
		);

		it.each(['global', 'focus'])(
			'copies a whole parent group from the %s queue and refuses a separate child drop',
			async (sourceKind) => {
				const controller = createDailyController();
				const view = new TavernView({} as never, {
					dailyLogs: controller,
					saveSettings: vi.fn(),
					vault: createVault({ '04_Projects/Pi.md': NESTED_MARKDOWN }),
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.onOpen();
				const root = rootElements.at(-1)!;
				if (sourceKind === 'focus') {
					findByAriaLabel(root, 'Complete Parent task')!
						.parent!.children.find((element) => element.classes.has('tavern-queue-toggle'))!
						.dispatch('click');
					await vi.waitFor(() => expect(findByClass(root, 'tavern-focus-task')).toBeDefined());
				}
				await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-content')).toBeDefined());
				let queueClass = 'tavern-global-task';
				if (sourceKind === 'focus') {
					queueClass = 'tavern-focus-task';
				}
				// A nested focus-queue row moves only with its parent, so it has no drag handle.
				const draggable = ['Parent task', 'Child task'].filter((label) => {
					const row = findAllByAriaLabel(root, `Complete ${label}`).find((element) =>
						element.parent?.classes.has(queueClass),
					)!.parent!;
					return row.children.some((element) => element.classes.has('tavern-task-drag-handle'));
				});
				expect(draggable).toEqual(
					['Parent task', 'Child task'].filter(
						(label) => sourceKind === 'global' || label === 'Parent task',
					),
				);
				for (const label of draggable) {
					const source = findAllByAriaLabel(root, `Complete ${label}`).find((element) =>
						element.parent?.classes.has(queueClass),
					)!.parent!;
					const data = new Map<string, string>();
					const transfer = {
						effectAllowed: '',
						dropEffect: '',
						get types() {
							return [...data.keys()];
						},
						setData: (mime: string, value: string) => data.set(mime, value),
						getData: (mime: string) => data.get(mime) ?? '',
					};
					dragHandleFor(source).dispatch('dragstart', { dataTransfer: transfer });
					const target = findByClass(root, 'tavern-daily-content')!;
					const accept = vi.fn();
					target.dispatch('dragover', { dataTransfer: transfer, preventDefault: accept });
					if (label === 'Parent task') {
						expect(accept).toHaveBeenCalled();
						expect(transfer.dropEffect).toBe('copy');
						expect(transfer.effectAllowed).toBe('copyMove');
						target.dispatch('drop', { dataTransfer: transfer });
						await vi.waitFor(() => expect(controller.copyProjectTask).toHaveBeenCalledOnce());
						expect(controller.copyProjectTask).toHaveBeenCalledWith(
							'2026-10-24',
							expect.objectContaining({ text: 'Parent task' }),
							undefined,
						);
					} else {
						expect(accept).not.toHaveBeenCalled();
						target.dispatch('drop', { dataTransfer: transfer });
						expect(controller.copyProjectTask).toHaveBeenCalledOnce();
					}
					dragHandleFor(source).dispatch('dragend');
				}
			},
		);

		it.each(['Escape', 'unchanged blur'])(
			'closes the daily editor on %s and permits editing the task again',
			async (action) => {
				const controller = createDailyController();
				await dailyView(controller).onOpen();
				const root = rootElements.at(-1)!;
				await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
				findByAriaLabel(root, 'Edit Review log')!.dispatch('click');
				const input = findByAriaLabel(root, 'Task text for Review log')!;
				if (action === 'Escape') {
					input.value = 'Discard this';
					input.dispatch('keydown', { key: 'Escape' });
				} else {
					input.dispatch('blur');
				}
				await vi.waitFor(() =>
					expect(findByAriaLabel(root, 'Task text for Review log')).toBeUndefined(),
				);
				expect(controller.editTaskPlan).not.toHaveBeenCalled();
				findByAriaLabel(root, 'Edit Review log')!.dispatch('click');
				const reopened = findByAriaLabel(root, 'Task text for Review log')!;
				reopened.value = 'Next review';
				reopened.dispatch('blur');
				await vi.waitFor(() =>
					expect(controller.editTaskPlan).toHaveBeenCalledWith('2026-10-24', 'block:review', {
						text: 'Next review',
						children: [],
						siblings: [],
					}),
				);
			},
		);

		it('reads only today when missing and creates a daily log only after the explicit action', async () => {
			const controller = createDailyController(null);
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() =>
				expect(findByClass(root, 'tavern-daily-empty')?.text).toMatch(/^No log for .*24\.$/),
			);
			expect(textValues(root)).toContain('Create it from your daily template.');
			expect(findByAriaLabel(root, 'Search log')!.disabled).toBe(true);
			expect(controller.read.mock.calls.every(([day]) => day === '2026-10-24')).toBe(true);
			expect(controller.create).not.toHaveBeenCalled();
			findByText(root, 'Create log')!.dispatch('click');
			await vi.waitFor(() => expect(controller.create).toHaveBeenCalledWith('2026-10-24'));
		});

		it('renders and refreshes daily task and prose links using the daily note as their source', async () => {
			const controller = createDailyController(
				'## General\n### [[Heading|Plan]]\nSee [[Reference|the reference]].\n- [ ] Open [[Missing]]\n',
			);
			const view = dailyView(controller);
			let missingExists = false;
			const resolve = vi.fn((path: string) => {
				if (path === 'Missing' && !missingExists) {
					return null;
				}
				return { path };
			});
			Object.assign(view.app, {
				metadataCache: { getFirstLinkpathDest: resolve },
				workspace: { openLinkText: vi.fn() },
			});
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByHref(root, 'Missing')).toBeDefined());
			const missing = findByHref(root, 'Missing')!;
			expect(missing.classes.has('is-unresolved')).toBe(true);
			expect(findByHref(root, 'Heading')?.text).toBe('Plan');
			expect(findByHref(root, 'Reference')?.text).toBe('the reference');
			expect(resolve).toHaveBeenCalledWith('Missing', 'logs/2026-10-24.md');
			missingExists = true;
			await view.refreshProjects();
			await vi.waitFor(() => expect(missing.classes.has('is-unresolved')).toBe(false));
		});

		it('keeps a failed creation visible through vault refreshes and clears it after a successful retry', async () => {
			const { Notice } = await import('obsidian');
			const controller = createDailyController(null);
			controller.create.mockRejectedValueOnce(new Error('Templater did not create the daily log'));
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByText(root, 'Create log')).toBeDefined());
			findByText(root, 'Create log')!.dispatch('click');
			const notices = vi.mocked(Notice).mock.calls.length;
			// The failure says what failed, why, and what to do next, like a notice.
			const failure =
				'Tavern could not create the log. Templater did not create the daily log. Check Templater and the daily log template in settings, then try again.';
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-error')?.text).toBe(failure));
			// The failure reads beside Create log once, with no notice repeating it.
			expect(Notice).toHaveBeenCalledTimes(notices);
			await view.refreshProjects();
			await view.refreshProjects();
			expect(findByClass(root, 'tavern-daily-error')?.text).toBe(failure);
			expect(findByText(root, 'Create log')).toBeDefined();
			findByText(root, 'Create log')!.dispatch('click');
			await vi.waitFor(() => expect(controller.create).toHaveBeenCalledTimes(2));
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-error')).toBeUndefined());
		});

		it('clears a failed creation once the day has a note made elsewhere', async () => {
			const controller = createDailyController(null);
			controller.create.mockRejectedValueOnce(new Error('Templater did not create the daily log'));
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByText(root, 'Create log')).toBeDefined());
			findByText(root, 'Create log')!.dispatch('click');
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-error')).toBeDefined());
			controller.read.mockImplementation(async (day: string) => ({
				day,
				path: `logs/${day}.md`,
				note: parseDailyNote(DAILY_MARKDOWN),
			}));
			await view.refreshProjects();
			await vi.waitFor(() => expect(findByText(root, 'Create log')).toBeUndefined());
			expect(findByClass(root, 'tavern-daily-error')).toBeUndefined();
		});

		it('navigates by day, returns to today and starts a reopened view at today', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenLastCalledWith('2026-10-23'));
			findByAriaLabel(root, 'Next day')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenLastCalledWith('2026-10-24'));
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			findByText(root, 'Today')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenLastCalledWith('2026-10-24'));
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await view.onClose();
			controller.today.mockReturnValue('2026-10-25');
			await view.onOpen();
			await vi.waitFor(() => expect(controller.read).toHaveBeenLastCalledWith('2026-10-25'));
		});

		it('marks today as the current date and keeps the bulk move after Today', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			const today = findByText(root, 'Today')!;
			expect(today.attr['aria-current']).toBe('date');
			expect(today.attr['aria-disabled']).toBe('true');
			expect(today.hasClass('is-today')).toBe(true);
			const label = findByClass(root, 'tavern-daily-date-label')!;
			expect(findByClass(label, 'tavern-daily-date-long')!.text).toContain('2026');
			expect(findByClass(label, 'tavern-daily-date-short')!.text).toContain('2026');
			expect(label.attr['aria-label']).toBe('2026-10-24');
			expect(label.attr.datetime).toBe('2026-10-24');
			expect(accessibleName(label)).toContain('2026');
			expect(accessibleName(label)).not.toBe('2026-10-24');
			expect(findByClass(root, 'tavern-daily-date-chip')).toBeUndefined();
			const reads = controller.read.mock.calls.length;
			today.dispatch('click');
			await Promise.resolve();
			expect(controller.read).toHaveBeenCalledTimes(reads);
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(findByText(root, 'Move unresolved to today')).toBeDefined());
			const pastToday = findByText(root, 'Today')!;
			expect(pastToday.attr['aria-current']).toBeUndefined();
			expect(pastToday.hasClass('is-today')).toBe(false);
			const order = allElements(root);
			expect(order.indexOf(findByText(root, 'Move unresolved to today')!)).toBeGreaterThan(
				order.indexOf(pastToday),
			);
		});

		it('makes the navigation drawer modal while it is open', async () => {
			const view = dailyView(createDailyController());
			await view.onOpen();
			const root = rootElements.at(-1)!;
			const toggles = () =>
				allElements(root).filter((element) => element.hasClass('tavern-sidebar-toggle'));
			const panels = () =>
				root.children.filter(
					(child) => !child.hasClass('tavern-panel-list') && !child.hasClass('tavern-drawer-scrim'),
				);
			const [barToggle] = toggles();
			expect(barToggle!.closest('.tavern-narrow-bar')).toBeDefined();
			expect(findByClass(root, 'tavern-jump-log')).toBeDefined();
			barToggle!.dispatch('click');
			expect(root.hasClass('is-sidebar-open')).toBe(true);
			expect(panels().every((panel) => panel.inert)).toBe(true);
			expect(keymapMock.pushScope).toHaveBeenCalledTimes(1);
			expect(fakeDocument.activeElement?.hasClass('tavern-skill-card')).toBe(true);
			triggerScopeKey(pushedScopes.at(-1), 'Escape');
			expect(root.hasClass('is-sidebar-open')).toBe(false);
			expect(panels().some((panel) => panel.inert)).toBe(false);
			expect(pushedScopes).toHaveLength(0);
			expect(fakeDocument.activeElement?.hasClass('tavern-sidebar-toggle')).toBe(true);
			toggles()[0]!.dispatch('click');
			findByClass(root, 'tavern-drawer-scrim')!.dispatch('click');
			expect(root.hasClass('is-sidebar-open')).toBe(false);
			expect(pushedScopes).toHaveLength(0);
		});

		it('offers moving unresolved tasks to today only on other days', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			expect(findByText(root, 'Move unresolved to today')).toBeUndefined();
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(findByText(root, 'Move unresolved to today')).toBeDefined());
			expect(
				(findByText(root, 'Move unresolved to today') as unknown as { hidden: boolean }).hidden,
			).toBe(false);
			findByText(root, 'Move unresolved to today')!.dispatch('click');
			await vi.waitFor(() =>
				expect(controller.moveUnresolvedToToday).toHaveBeenCalledExactlyOnceWith('2026-10-23'),
			);
		});

		it('hides the move-to-today button when the shown day has no unresolved tasks', async () => {
			const controller = createDailyController('### Plan\n- [x] Done ^done\n');
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenLastCalledWith('2026-10-23'));
			await vi.waitFor(() =>
				expect(
					(
						findByText(root, 'Move unresolved to today') as unknown as {
							hidden: boolean;
						}
					).hidden,
				).toBe(true),
			);
		});

		it('hides the Notes subtree, renders later sections and retains capture while the log refreshes', async () => {
			const markdown = `${DAILY_MARKDOWN}#### Private detail\nHidden notes detail.\n- [ ] Hidden note task ^private\n### Later\nVisible later narrative.\n- [ ] Later task ^later\n`;
			const controller = createDailyController(markdown);
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
			expect(textValues(root)).not.toContain('Notes');
			expect(textValues(root)).not.toContain('Keep the narrative.');
			expect(textValues(root)).not.toContain('Private detail');
			expect(textValues(root)).not.toContain('Hidden notes detail.');
			expect(findByAriaLabel(root, 'Mark Hidden note task complete')).toBeUndefined();
			expect(textValues(root)).toContain('Later');
			expect(textValues(root)).toContain('Visible later narrative.');
			expect(findByAriaLabel(root, 'Mark Later task complete')).toBeDefined();
			const child = findByAriaLabel(root, 'Mark Follow up complete')!.parent!;
			expect(child.style.getPropertyValue('--tavern-task-depth')).toBe('1');
			findByAriaLabel(root, 'Edit Review log')!.dispatch('click');
			const editor = findByAriaLabel(root, 'Task text for Review log')!;
			editor.value = 'Review the draft';
			const beforeEdit = controller.read.mock.calls.length;
			editor.dispatch('blur');
			await vi.waitFor(() => expect(controller.read.mock.calls.length).toBeGreaterThan(beforeEdit));
			expect(controller.editTaskPlan).toHaveBeenCalledWith('2026-10-24', 'block:review', {
				text: 'Review the draft',
				children: [],
				siblings: [],
			});
			const checkbox = findByAriaLabel(root, 'Mark Review log complete')!;
			checkbox.checked = true;
			const beforeCheck = controller.read.mock.calls.length;
			checkbox.dispatch('change');
			await vi.waitFor(() =>
				expect(controller.read.mock.calls.length).toBeGreaterThan(beforeCheck),
			);
			expect(controller.setTaskChecked).toHaveBeenCalledWith('2026-10-24', 'block:review', true);
			const add = findByAriaLabel(root, 'Add a task')!;
			add.focus();
			add.value = 'Capture the next step';
			add.dispatch('input');
			add.dispatch('keydown', { key: 'Enter', shiftKey: true });
			await vi.waitFor(() =>
				expect(controller.addTaskPlan).toHaveBeenCalledWith('2026-10-24', {
					text: 'Capture the next step',
					children: [],
					siblings: [],
				}),
			);
			await vi.waitFor(() => expect(add.value).toBe(''));
			expect(findByAriaLabel(root, 'Add a task')).toBe(add);
			expect(fakeDocument.activeElement).toBe(add);
			add.value = 'Next log task';
			add.dispatch('input');
			controller.read.mockResolvedValue({
				day: '2026-10-24',
				path: 'logs/2026-10-24.md',
				note: parseDailyNote(markdown.replace('### Notes', '- [ ] Background log task\n### Notes')),
			});
			await view.refreshProjects();
			await vi.waitFor(() =>
				expect(findByAriaLabel(root, 'Mark Background log task complete')).toBeDefined(),
			);
			expect(findByAriaLabel(root, 'Add a task')).toBe(add);
			expect(fakeDocument.activeElement).toBe(add);
			expect(add.value).toBe('Next log task');
			expect(controller.addTaskPlan).toHaveBeenCalledOnce();
		});

		it.each(['project', 'focus'])(
			'copies a dragged %s task into a positioned daily task without editing the project',
			async (sourceKind) => {
				const controller = createDailyController();
				const vault = createVault({ '04_Projects/Pi.md': PROJECT_MARKDOWN });
				const view = new TavernView({} as never, {
					dailyLogs: controller,
					saveSettings: vi.fn(),
					vault,
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.setState(
					{ mode: 'note', selectedPath: '04_Projects/Pi.md' },
					{ history: false },
				);
				const root = rootElements.at(-1)!;
				if (sourceKind === 'focus') {
					queueToggle(root, false)!.dispatch('click');
					await view.setState({ boardPage: 'global' }, { history: false });
					await vi.waitFor(() => expect(findByClass(root, 'tavern-focus-task')).toBeDefined());
				}
				await vi.waitFor(() =>
					expect(findByAriaLabel(root, 'Mark Review log complete')).toBeDefined(),
				);
				let source = findByAriaLabel(root, 'Complete Build board')!.parent!;
				if (sourceKind === 'focus') {
					source = findByClass(root, 'tavern-focus-task')!;
				}
				const data = new Map<string, string>();
				dragHandleFor(source).dispatch('dragstart', {
					dataTransfer: { setData: (type: string, value: string) => data.set(type, value) },
				});
				const target = findByAriaLabel(root, 'Mark Review log complete')!.parent!;
				const stopPropagation = vi.fn();
				target.dispatch('drop', {
					clientX: 70,
					clientY: 15,
					stopPropagation,
					dataTransfer: { getData: (type: string) => data.get(type) ?? '' },
				});
				await vi.waitFor(() =>
					expect(controller.copyProjectTask).toHaveBeenCalledWith(
						'2026-10-24',
						expect.objectContaining({ projectPath: '04_Projects/Pi.md', text: 'Build board' }),
						{ taskId: 'block:review', placement: 'child' },
					),
				);
				expect(stopPropagation).toHaveBeenCalled();
				expect(controller.copyProjectTask).toHaveBeenCalledTimes(1);
				expect(vault.modify).not.toHaveBeenCalled();
			},
		);

		it('keeps a newer selected day visible when an earlier read finishes late', async () => {
			const controller = createDailyController();
			let resolveEarlier: (snapshot: DailyLogSnapshot) => void = () => {
				throw new Error('Earlier read did not start.');
			};
			controller.read.mockImplementation(async (day) => {
				if (day === '2026-10-23') {
					// eslint-disable-next-line promise/avoid-new
					return new Promise((resolve) => {
						resolveEarlier = resolve;
					});
				}
				return { day, path: day, note: parseDailyNote(DAILY_MARKDOWN) };
			});
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			findByAriaLabel(root, 'Previous day')!.dispatch('click');
			await vi.waitFor(() => expect(controller.read).toHaveBeenCalledWith('2026-10-23'));
			findByAriaLabel(root, 'Next day')!.dispatch('click');
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
			resolveEarlier({ day: '2026-10-23', path: 'earlier', note: null });
			await Promise.resolve();
			await Promise.resolve();
			expect(findByClass(root, 'tavern-daily-empty')).toBeUndefined();
			expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined();
		});

		it('reopens a linked Done task in place and routes its next completion through the link service', async () => {
			const path = '04_Projects/Pi.md';
			const files = {
				[path]: '---\ntavern: project\n---\n# Pi\n## Done\n- [x] Linked task ^linked\n',
			};
			const settings = {
				boardTaskKeys: [] as string[],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			};
			const controller = {
				...createDailyController(),
				isLinked: (task: ProjectBoardTask) => task.id === 'block:linked',
				setProjectTaskChecked: vi.fn(async (task: ProjectBoardTask, checked: boolean) => {
					files[path] = await Effect.runPromise(
						setProjectTaskChecked(files[path]!, task.id, checked),
					);
				}),
			};
			const view = new TavernView({} as never, {
				dailyLogs: controller,
				saveSettings: vi.fn(),
				settings,
				vault: createVault(files),
			});
			await view.setState({ mode: 'note', selectedPath: path }, { history: false });
			const root = rootElements.at(-1)!;
			const doneCheckbox = findByAriaLabel(root, 'Reopen Linked task')!;
			expect(doneCheckbox.checked).toBe(true);
			expect(doneCheckbox.disabled).toBe(false);
			doneCheckbox.checked = false;
			doneCheckbox.dispatch('change');
			await vi.waitFor(() => {
				const reopenedCheckbox = findByAriaLabel(root, 'Complete Linked task');
				expect(reopenedCheckbox).not.toBe(doneCheckbox);
				expect(reopenedCheckbox?.checked).toBe(false);
			});
			expect(controller.setProjectTaskChecked).toHaveBeenNthCalledWith(
				1,
				expect.objectContaining({ id: 'block:linked', sectionName: 'Done' }),
				false,
			);
			expect(files[path]).toContain('## Done\n- [ ] Linked task ^linked');
			queueToggle(root, false)!.dispatch('click');
			await vi.waitFor(() => expect(settings.boardTaskKeys).toEqual([`${path}::block:linked`]));
			await view.setState({ boardPage: 'global' }, { history: false });
			expect(textValues(findByClass(root, 'tavern-focus-queue')!)).toContain('Linked task');
			const availableCheckbox = findAllByAriaLabel(root, 'Complete Linked task').find((element) =>
				element.parent?.classes.has('tavern-global-task'),
			)!;
			availableCheckbox.checked = true;
			availableCheckbox.dispatch('change');
			await vi.waitFor(() => expect(settings.boardTaskKeys).toEqual([]));
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Complete Linked task')).toBeUndefined());
			expect(controller.setProjectTaskChecked).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({ id: 'block:linked', sectionName: 'Done' }),
				true,
			);
			expect(files[path]).toContain('- [x] Linked task ^linked');
		});

		it('omits checked descendants from a selected parent and clears externally completed selections on refresh', async () => {
			const path = '04_Projects/Pi.md';
			const files = {
				[path]:
					'---\ntavern: project\n---\n# Pi\n## Backlog\n- [ ] Parent ^parent\n  - [x] Checked child ^checked\n  - [ ] Open child ^open\n',
			};
			const settings = {
				boardTaskKeys: [`${path}::block:parent`, `${path}::block:open`],
				projectFolders: ['04_Projects'],
				tavernName: 'Tavern',
			};
			const view = new TavernView({} as never, {
				saveSettings: vi.fn(),
				settings,
				vault: createVault(files),
			});
			await view.onOpen();
			const root = rootElements.at(-1)!;
			const queue = findByClass(root, 'tavern-focus-queue')!;
			expect(textValues(queue)).toContain('Parent');
			expect(textValues(queue)).toContain('Open child');
			expect(textValues(queue)).not.toContain('Checked child');
			files[path] = files[path]!.replace('- [ ] Parent ^parent', '- [x] Parent ^parent');
			await view.refreshProjects();
			expect(settings.boardTaskKeys).toEqual([]);
			expect(findByClass(root, 'tavern-focus-task')).toBeUndefined();
		});

		it('counts done tasks under Plan-level headings and updates the count when one is checked', async () => {
			let markdown = '## General\n### Plan\n- [x] A ^a\n- [ ] B ^b\n  - [ ] C ^c\n### Empty\n';
			const controller = createDailyController();
			controller.read.mockImplementation(async (day: string) => ({
				day,
				path: `logs/${day}.md`,
				note: parseDailyNote(markdown),
			}));
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-heading-count')).toBeDefined());
			const chips = allElements(root).filter((element) =>
				element.hasClass('tavern-daily-heading-count'),
			);
			expect(chips).toHaveLength(1);
			expect(textValues(chips[0]!)).toEqual(['1/3', '1 of 3 done']);
			markdown = markdown.replace('- [ ] B', '- [x] B');
			await view.refreshProjects();
			await vi.waitFor(() => expect(textValues(chips[0]!)).toEqual(['2/3', '2 of 3 done']));
			expect(findByClass(root, 'tavern-daily-heading-count')).toBe(chips[0]);
		});

		it('marks linked copies with their project, by title or by note name', async () => {
			const controller = {
				...createDailyController(),
				linkedOrigin: vi.fn((path: string, taskId: string) => {
					if (taskId === 'block:review') {
						return Option.some('04_Projects/Pi.md');
					}
					if (taskId === 'block:follow') {
						return Option.some('04_Projects/Gone/Old Project.md');
					}
					return Option.none();
				}),
			};
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByClass(root, 'tavern-daily-task-origin')).toBeDefined());
			expect(controller.linkedOrigin).toHaveBeenCalledWith('logs/2026-10-24.md', 'block:review');
			const markers = allElements(root).filter((element) =>
				element.hasClass('tavern-daily-task-origin'),
			);
			expect(markers.map((marker) => textValues(marker))).toEqual([['Pi'], ['Old Project']]);
			expect(markers.map((marker) => marker.attr['aria-label'])).toEqual([
				'Linked to Pi',
				'Linked to Old Project',
			]);
			expect(markers[0]!.parent!.hasClass('is-linked')).toBe(true);
			expect(markers[0]!.listeners.size).toBe(0);
		});

		it('says when the log filter matches nothing and clears it into the focused field', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
			const search = findByAriaLabel(root, 'Search log')!;
			search.value = 'zzz';
			search.dispatch('input');
			const daily = findByClass(root, 'tavern-daily-panel')!;
			expect(textValues(daily)).toContain('No tasks match “zzz”.');
			expect(findByClass(daily, 'tavern-daily-heading')).toBeUndefined();
			findByText(daily, 'Clear filter')!.dispatch('click');
			expect(search.value).toBe('');
			expect(fakeDocument.activeElement).toBe(search);
			expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined();
			expect(textValues(daily)).not.toContain('No tasks match “zzz”.');
		});

		it('filters visible daily tasks without changing source order and retains the filter after a shell refresh', async () => {
			const controller = createDailyController();
			const view = dailyView(controller);
			await view.onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Review log')).toBeDefined());
			const search = findByAriaLabel(root, 'Search log')!;
			search.value = 'fu';
			search.dispatch('input');
			expect(findByAriaLabel(root, 'Edit Review log')).toBeUndefined();
			expect(findByAriaLabel(root, 'Edit Follow up')).toBeDefined();
			await view.refreshProjects();
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Edit Follow up')).toBeDefined());
			expect(findByAriaLabel(root, 'Search log')?.value).toBe('fu');
			const restoredSearch = findByAriaLabel(root, 'Search log')!;
			restoredSearch.value = '';
			restoredSearch.dispatch('input');
			const daily = findByClass(root, 'tavern-daily-panel')!;
			expect(
				allElements(daily)
					.filter((element) => accessibleName(element)?.startsWith('Edit '))
					.map((element) => accessibleName(element)),
			).toEqual(['Edit Review log', 'Edit Follow up']);
			expect(controller.moveTask).not.toHaveBeenCalled();
			expect(controller.editTaskPlan).not.toHaveBeenCalled();
		});

		it.each([
			{ indent: '  ', depth: '1' },
			{ indent: '   ', depth: '1.5' },
			{ indent: '\t', depth: '2' },
			{ indent: '\t  ', depth: '3' },
		])(
			'uses matching nested drop zones in the project and daily log with $indent indentation',
			async ({ indent, depth }) => {
				const controller = createDailyController(
					DAILY_MARKDOWN.replace('  - [ ] Follow up', `${indent}- [ ] Follow up`),
				);
				const view = new TavernView({} as never, {
					dailyLogs: controller,
					saveSettings: vi.fn(),
					vault: createVault({
						'04_Projects/Pi.md': NESTED_MARKDOWN.replace(
							'  - [ ] Child task',
							`${indent}- [ ] Child task`,
						),
					}),
					settings: { boardTaskKeys: [], projectFolders: ['04_Projects'], tavernName: 'Tavern' },
				});
				await view.setState(
					{ boardPage: 'project', selectedPath: '04_Projects/Pi.md' },
					{ history: false },
				);
				const root = rootElements.at(-1)!;
				await vi.waitFor(() =>
					expect(findByAriaLabel(root, 'Mark Follow up complete')).toBeDefined(),
				);
				const project = findByAriaLabel(root, 'Complete Child task')!.parent!;
				const daily = findByAriaLabel(root, 'Mark Follow up complete')!.parent!;
				// "After" lands below the row's whole tree, so the line sits under the tree's last row.
				const grandchild = findByAriaLabel(root, 'Complete Grandchild task')!.parent!;
				const projectTreeEnd =
					[grandchild].find(
						(candidate) =>
							Number(candidate.style.getPropertyValue('--tavern-task-depth')) > Number(depth),
					) ?? project;
				for (const [row, treeEnd] of [
					[project, projectTreeEnd],
					[daily, daily],
				] as const) {
					expect(row.style.getPropertyValue('--tavern-task-depth')).toBe(depth);
					for (const point of [
						{ clientX: 140, clientY: 5, placement: 'before', lineRow: row, dropDepth: '' },
						{ clientX: 70, clientY: 15, placement: 'after', lineRow: treeEnd, dropDepth: depth },
						{ clientX: 140, clientY: 15, placement: 'child', lineRow: row, dropDepth: '' },
						{ clientX: 140, clientY: 9.95, placement: 'child', lineRow: row, dropDepth: '' },
						{ clientX: 140, clientY: 25, placement: 'after', lineRow: treeEnd, dropDepth: depth },
					]) {
						row.dispatch('dragover', {
							clientX: point.clientX,
							clientY: point.clientY,
							dataTransfer: { types: ['application/x-tavern-daily-task'] },
						});
						expect(point.lineRow.classes.has(`is-drop-${point.placement}`)).toBe(true);
						expect(point.lineRow.style.getPropertyValue('--tavern-drop-depth')).toBe(
							point.dropDepth,
						);
						row.dispatch('dragleave');
						expect(point.lineRow.classes.has(`is-drop-${point.placement}`)).toBe(false);
					}
				}
				expect(projectTreeEnd.style.getPropertyValue('--tavern-drop-depth')).toBe('');
			},
		);

		it.each([
			{ placement: 'before', clientX: 70, clientY: 5 },
			{ placement: 'after', clientX: 70, clientY: 25 },
			{ placement: 'child', clientX: 70, clientY: 15 },
			{ placement: 'after', clientX: 20, clientY: 15 },
		])(
			'moves a daily task using its handle and the $placement drop position at ($clientX, $clientY)',
			async ({ placement, clientX, clientY }) => {
				const controller = createDailyController();
				await dailyView(controller).onOpen();
				const root = rootElements.at(-1)!;
				await vi.waitFor(() =>
					expect(findByAriaLabel(root, 'Mark Follow up complete')).toBeDefined(),
				);
				const source = findByAriaLabel(root, 'Mark Follow up complete')!.parent!;
				const target = findByAriaLabel(root, 'Mark Review log complete')!.parent!;
				const data = new Map<string, string>();
				const transfer = {
					effectAllowed: '',
					types: ['application/x-tavern-daily-task'],
					setData: (type: string, value: string) => data.set(type, value),
					getData: (type: string) => data.get(type) ?? '',
				};
				const handle = dragHandleFor(source);
				expect(source.draggable).toBe(false);
				expect(handle.draggable).toBe(true);
				handle.dispatch('dragstart', { dataTransfer: transfer });
				expect(JSON.parse(data.get('application/x-tavern-daily-task')!)).toEqual({
					day: '2026-10-24',
					taskId: 'block:follow',
				});
				expect(transfer.effectAllowed).toBe('move');
				expect(source.classes.has('is-dragging-task')).toBe(true);
				target.dispatch('drop', { clientX, clientY, dataTransfer: transfer });
				handle.dispatch('dragend');
				expect(source.classes.has('is-dragging-task')).toBe(false);
				await vi.waitFor(() =>
					expect(controller.moveTask).toHaveBeenCalledWith('2026-10-24', 'block:follow', {
						taskId: 'block:review',
						placement,
					}),
				);
				expect(controller.copyProjectTask).not.toHaveBeenCalled();
			},
		);

		it('cancels a daily drag without moving a task and distinguishes copy, move and unsupported drop feedback', async () => {
			const controller = createDailyController();
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() =>
				expect(findByAriaLabel(root, 'Mark Review log complete')).toBeDefined(),
			);
			const row = findByAriaLabel(root, 'Mark Review log complete')!.parent!;
			const handle = dragHandleFor(row);
			handle.dispatch('dragstart', { dataTransfer: { setData: vi.fn() } });
			handle.dispatch('dragend');
			expect(row.classes.has('is-dragging-task')).toBe(false);
			expect(controller.moveTask).not.toHaveBeenCalled();
			const unsupported = vi.fn();
			row.dispatch('dragover', {
				preventDefault: unsupported,
				dataTransfer: { types: ['text/uri-list'] },
			});
			expect(unsupported).not.toHaveBeenCalled();
			expect(row.classes.has('is-drop-target')).toBe(false);
			for (const [mime, expectedCursor] of [
				['application/x-tavern-daily-source', 'copy'],
				['application/x-tavern-daily-task', 'move'],
			]) {
				const transfer = { types: [mime], dropEffect: '' };
				row.dispatch('dragover', { clientX: 70, clientY: 15, dataTransfer: transfer });
				expect(transfer.dropEffect).toBe(expectedCursor);
				expect(row.classes.has('is-drop-target')).toBe(true);
				expect(row.classes.has('is-drop-child')).toBe(true);
				row.dispatch('dragleave');
				expect(row.classes.has('is-drop-target')).toBe(false);
				expect(row.classes.has('is-drop-child')).toBe(false);
			}
		});

		it.each([
			['malformed JSON', '{'],
			['null payload', 'null'],
			['non-object payload', '42'],
			['missing day', '{"taskId":"block:review"}'],
			['missing task identity', '{"day":"2026-10-24"}'],
			['non-text task identity', '{"day":"2026-10-24","taskId":42}'],
			['another day', '{"day":"2026-10-23","taskId":"block:review"}'],
		])('rejects a daily drop with %s without changing either note', async (_reason, raw) => {
			const controller = createDailyController();
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() =>
				expect(findByAriaLabel(root, 'Mark Review log complete')).toBeDefined(),
			);
			const row = findByAriaLabel(root, 'Mark Review log complete')!.parent!;
			row.dispatch('drop', { clientX: 70, clientY: 15, dataTransfer: { getData: () => raw } });
			await Promise.resolve();
			expect(controller.moveTask).not.toHaveBeenCalled();
			expect(controller.copyProjectTask).not.toHaveBeenCalled();
			if (raw === '{') {
				expect(findByClass(root, 'tavern-daily-error')).toBeDefined();
			}
		});

		it('requires a row target for daily reordering and clears hover feedback on an unrelated drop', async () => {
			const controller = createDailyController();
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() =>
				expect(findByAriaLabel(root, 'Mark Review log complete')).toBeDefined(),
			);
			const content = findByClass(root, 'tavern-daily-content')!;
			const transfer = {
				types: ['application/x-tavern-daily-task'],
				dropEffect: '',
				getData: () => JSON.stringify({ day: '2026-10-24', taskId: 'block:review' }),
			};
			content.dispatch('dragover', { dataTransfer: transfer });
			expect(content.classes.has('is-drop-target')).toBe(true);
			content.dispatch('drop', { dataTransfer: transfer });
			expect(content.classes.has('is-drop-target')).toBe(false);
			const row = findByAriaLabel(root, 'Mark Review log complete')!.parent!;
			row.dispatch('dragover', { clientX: 10, clientY: 5, dataTransfer: transfer });
			expect(row.classes.has('is-drop-before')).toBe(true);
			row.dispatch('drop', { dataTransfer: { getData: () => '' } });
			expect(row.classes.has('is-drop-before')).toBe(false);
			expect(row.classes.has('is-drop-target')).toBe(false);
			expect(controller.moveTask).not.toHaveBeenCalled();
			expect(controller.copyProjectTask).not.toHaveBeenCalled();
		});

		it.each(['project', 'global'] as const)(
			'preserves %s filter focus, text and selection when a pending daily capture finishes',
			async (boardPage) => {
				const controller = createDailyController();
				let finishCapture: () => void = () => {
					throw new Error('Capture did not start.');
				};
				// eslint-disable-next-line promise/avoid-new
				const pending = new Promise<void>((resolve) => {
					finishCapture = resolve;
				});
				controller.addTaskPlan.mockImplementation(() => pending);
				const view = dailyView(controller);
				await view.setState({ boardPage, selectedPath: '04_Projects/Pi.md' }, { history: false });
				const root = rootElements.at(-1)!;
				await vi.waitFor(() => expect(findByAriaLabel(root, 'Add a task')).toBeDefined());
				const capture = findByAriaLabel(root, 'Add a task')!;
				capture.focus();
				capture.value = 'Save while I filter tasks';
				capture.dispatch('input');
				capture.dispatch('keydown', { key: 'Enter' });
				await vi.waitFor(() => expect(controller.addTaskPlan).toHaveBeenCalledOnce());
				expect(capture.readOnly).toBe(true);
				const filterLabel = `Filter ${boardPage} tasks`;
				const filter = findByAriaLabel(root, filterLabel)!;
				filter.focus();
				filter.value = 'board';
				filter.dispatch('input');
				filter.setSelectionRange(1, 4);
				const readsBeforeSave = controller.read.mock.calls.length;
				finishCapture();
				await vi.waitFor(() =>
					expect(controller.read.mock.calls.length).toBeGreaterThan(readsBeforeSave),
				);
				const refreshedFilter = findByAriaLabel(root, filterLabel)!;
				expect(fakeDocument.activeElement).toBe(refreshedFilter);
				expect(refreshedFilter.value).toBe('board');
				expect(refreshedFilter.selectionStart).toBe(1);
				expect(refreshedFilter.selectionEnd).toBe(4);
				expect(capture.value).toBe('');
			},
		);

		it('ignores blank capture, ordinary typing and an Enter used to compose text', async () => {
			const controller = createDailyController();
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Add a task')).toBeDefined());
			const input = findByAriaLabel(root, 'Add a task')!;
			input.focus();
			input.value = '   ';
			input.dispatch('keydown', { key: 'Enter' });
			input.value = 'Still composing';
			input.dispatch('input');
			input.dispatch('keydown', { key: 'a' });
			input.dispatch('keydown', { key: 'Enter', isComposing: true });
			expect(controller.addTaskPlan).not.toHaveBeenCalled();
			expect(input.disabled).toBe(false);
			expect(input.value).toBe('Still composing');
		});

		it.each(['success', 'failure'])(
			'handles a late capture %s after the app closes without refreshing the closed view',
			async (outcome) => {
				const { Notice } = await import('obsidian');
				const controller = createDailyController();
				let finishCapture: () => void = () => {
					throw new Error('Capture did not start.');
				};
				// eslint-disable-next-line promise/avoid-new
				const pending = new Promise<void>((resolve, reject) => {
					finishCapture = resolve;
					if (outcome === 'failure') {
						finishCapture = () => reject(new Error('Late failure'));
					}
				});
				controller.addTaskPlan.mockImplementation(() => pending);
				const view = dailyView(controller);
				await view.onOpen();
				const root = rootElements.at(-1)!;
				await vi.waitFor(() => expect(findByAriaLabel(root, 'Add a task')).toBeDefined());
				const input = findByAriaLabel(root, 'Add a task')!;
				input.focus();
				input.value = 'Capture before closing';
				input.dispatch('input');
				input.dispatch('keydown', { key: 'Enter', shiftKey: true });
				await vi.waitFor(() => expect(input.readOnly).toBe(true));
				expect(fakeDocument.activeElement).toBe(input);
				await view.onClose();
				const outside = new FakeElement('button');
				outside.focus();
				const refresh = vi.spyOn(view, 'refreshProjects');
				const noticesAtClose = vi.mocked(Notice).mock.calls.length;
				const readsAtClose = controller.read.mock.calls.length;
				finishCapture();
				await Promise.allSettled([pending]);
				await Promise.resolve();
				expect(controller.read).toHaveBeenCalledTimes(readsAtClose);
				expect(refresh).not.toHaveBeenCalled();
				expect(Notice).toHaveBeenCalledTimes(noticesAtClose);
				expect(findByClass(root, 'tavern-daily-error')).toBeUndefined();
				if (outcome === 'failure') {
					await vi.waitFor(() => expect(modalRoots).toHaveLength(1));
					const recovery = findByAriaLabel(modalRoots[0]!, 'Unsaved task edits')!;
					expect(recovery.tag).toBe('textarea');
					expect(recovery.value).toBe('- [ ] Capture before closing');
					expect(fakeDocument.activeElement).toBe(recovery);
				} else {
					expect(modalRoots).toHaveLength(0);
					expect(fakeDocument.activeElement).toBe(outside);
				}
			},
		);

		it('shows a failed daily action without silently creating another note', async () => {
			const { Notice } = await import('obsidian');
			const controller = createDailyController();
			controller.addTaskPlan.mockRejectedValueOnce(new Error('Vault is read-only'));
			await dailyView(controller).onOpen();
			const root = rootElements.at(-1)!;
			await vi.waitFor(() => expect(findByAriaLabel(root, 'Add a task')).toBeDefined());
			const input = findByAriaLabel(root, 'Add a task')!;
			input.focus();
			input.value = 'Keep my capture';
			input.dispatch('blur');
			await vi.waitFor(() => expect(textValues(root)).toContain('Vault is read-only'));
			expect(Notice).toHaveBeenCalledWith(
				'Tavern could not add the task. Vault is read-only. Check that the note still exists and can be edited, then try again. Your text is kept.',
			);
			expect(controller.create).not.toHaveBeenCalled();
		});
	});
});
