/* eslint-disable eslint/func-style, eslint/max-lines, eslint/max-statements, eslint/no-magic-numbers */
import { Cause, Duration, Effect, Exit, Match, Option } from 'effect';
import {
	Component,
	getLinkpath,
	ItemView,
	Menu,
	Notice,
	Scope,
	setIcon,
	setTooltip,
	type WorkspaceLeaf,
} from 'obsidian';
import {
	createProjectBoardModel,
	placeTaskTree,
	queueTaskTree,
	toggleTaskTree,
} from './project-board-model';
import type { DailyLogController } from './daily-log-controller';
import DailyLogPane from './daily-log-pane';
import countLabel from './plural';
import { anchoredScrollTop, detailPageKey, restoredScrollTop, scrollSlack } from './detail-scroll';
import { activeFilter, filterNoMatchLabel } from './filter-empty';
import { keyTravel, resizedWidth, savedWidth, type ResizeDirection } from './resize-width';
import {
	errorMessage,
	failureNotice,
	noteFailureNotice,
	TASK_WRITE_NEXT_STEP,
	taskSubject,
} from './notice-text';
import { CHEVRON_TURN_MS, chevronTurn } from './chevron';
import { LANDED_MS, LANDING_WINDOW_MS, landingElapsed, WRITE_FAILED_MS } from './landing';
import { COMPLETE_HOLD_MS, rowLeave } from './completion-motion';
import { renameTops, SWAP_MS, type SwapGlide, swapGlides } from './reorder-motion';
import { projectTaskHasChildren } from './project-actions';
import {
	createProjectLibraryBuilder,
	filterTasks,
	inboxTaskBySelectionKey,
	isInboxPath,
	noteOpenTaskCount,
	projectTasks,
	selectionKey,
	taskNotes,
	taskSelectionKey,
	taskTreeKeys,
	type ProjectBoardTask,
	type ProjectLibrary,
	type ProjectSummary,
} from './project-library';
import {
	INBOX_TASK_MIME,
	inboxUnavailableMessage,
	isInboxNote,
	TASK_QUEUE_KEY_MIME,
	taskDragKeyMime,
	taskFilterCopy,
} from './inbox';
import { indentWidth, type ProjectTask } from './project-note';
import {
	projectMoveFolder,
	remapProjectTaskKeys,
	sidebarProjectSections,
	type SidebarProjectSection,
} from './project-move';
import {
	addVaultProjectTaskPlan,
	completeVaultProjectTask,
	deleteVaultProjectTaskPlan,
	editVaultProjectTaskPlan,
	loadVaultProjectLibrary,
	moveVaultProjectTask,
	moveVaultProjectTaskToPosition,
	reorderVaultProjectTask,
	setVaultProjectFocused,
	type ProjectVault,
} from './project-vault';
import { parseBoardPage, TAVERN_VIEW_TYPE, type TavernBoardPage } from './project-mode';
import type { TavernSettings } from './settings-defaults';
import {
	clearDropCues,
	clearTaskDropLine,
	endRowDrag,
	PROJECT_INDENT,
	showTaskDropLine,
	startRowDrag,
	taskDropPlacement,
	taskNestingDepth,
	taskSubtreeEnd,
	type TaskIndent,
} from './task-drag';
import {
	hasSiblingToward,
	queueDropTarget,
	queuedAncestor,
	queueMove,
	type QueueDrop,
	relativeTaskDepths,
	taskAncestors,
	taskBreadcrumb,
} from './task-nesting';
import { addTaskDeleteItems, CONTEXT_TARGET, ContextTarget } from './task-context-menu';
import { captureFocus, FOCUS_HOME, FOCUS_KEY, restoreFocus, revealFocus } from './focus-retention';
import { type LabelPart, RowLabels } from './row-labels';
import { type CardCount, inboxCardCount, queueCardCounts } from './sidebar-counts';
import { rowShortcut, type RowShortcut } from './row-shortcuts';
import type { TaskDeleteMode, TaskEditPlan } from './task-edit';
import showTaskEditRecovery from './task-edit-recovery';
import ProjectSuggestModal from './project-suggest-modal';
import { createTaskTextEditor, type TaskTextEditor } from './task-text-editor';
import {
	createTaskSearchClient,
	type TaskSearchClient,
	type SearchResult,
	type SearchRequest,
} from './task-search-service';

const LIST_RESIZE: ResizeConfig = {
	cssVar: '--tavern-list-width',
	direction: 'with-pointer',
	label: 'Resize the sidebar',
	max: () => 520,
	min: 200,
	setting: 'sidebarWidth',
};
/** Captain’s Log keeps at least 300px and at most 60% of the room beside the sidebar. */
const LOG_MAX_SHARE = 0.6;
const LOG_MIN_WIDTH = 300;
const EMPTY_LIBRARY: ProjectLibrary = { projects: [] };
/** The lists a task row can appear in; one task can show in several at once. */
type TaskRowList = 'available' | 'focus' | 'project' | 'search';
/** A rendered row's id: its list and the selection key of the task it shows. */
const rowId = (list: TaskRowList, key: string): string => JSON.stringify([list, key]);
const taskRowId = (list: TaskRowList, task: ProjectBoardTask | undefined): string =>
	rowId(list, taskSelectionKey(task));
/** A numeric custom property as the row renders it, or the fallback outside a styled window. */
const rowStyleNumber = (row: HTMLElement, property: string, fallback: number): number =>
	Option.fromNullable(row.ownerDocument.defaultView).pipe(
		Option.map((view) => Number.parseFloat(view.getComputedStyle(row).getPropertyValue(property))),
		Option.filter(Number.isFinite),
		Option.getOrElse(() => fallback),
	);
/** The indent a row is drawn with; narrow panes use a smaller step and fewer levels. */
const renderedIndent = (row: HTMLElement): TaskIndent => ({
	maxDepth: rowStyleNumber(row, '--tavern-indent-levels', PROJECT_INDENT.maxDepth),
	step: rowStyleNumber(row, '--tavern-indent', PROJECT_INDENT.step),
});
const taskRowsIn = (containerEl: HTMLElement): HTMLElement[] => [
	...Array.from(containerEl.querySelectorAll<HTMLElement>('.tavern-project-task')),
	...Array.from(containerEl.querySelectorAll<HTMLElement>('.tavern-focus-task')),
];
const NO_CLICKS = 0;
/** Where an item landed, found in the next render; `reveal` scrolls it into view if it is off-screen. */
type Landing = {
	/** The animation that runs the highlight, after which `cls` comes off. */
	readonly animation: string;
	readonly cls: string;
	readonly duration: number;
	readonly find: (root: HTMLElement) => Option.Option<HTMLElement>;
	/** When a render first drew the destination. */
	readonly landedAt: Option.Option<number>;
	readonly reveal: boolean;
	readonly until: number;
};
/**
 * Marks where a moved or added item landed with a brief accent fade that nothing waits on. A
 * destination redrawn during the fade continues from `elapsed` rather than starting over.
 */
const landOn = (
	element: HTMLElement,
	{ animation, cls, reveal }: Pick<Landing, 'animation' | 'cls' | 'reveal'>,
	elapsed: number,
): void => {
	element.style.setProperty('--tavern-flash-elapsed', `${elapsed}ms`);
	element.addClass(cls);
	element.addEventListener('animationend', (event) => {
		if (event.animationName === animation) {
			element.removeClass(cls);
		}
	});
	if (reveal && typeof element.scrollIntoView === 'function') {
		element.scrollIntoView({ block: 'nearest' });
	}
};
const SINGLE_CLICK = 1;
const CLIPPED_TOOLTIP_DELAY = 600;
/** Whether an element's content overflows its box, so part of it is hidden. */
const isClipped = (element: HTMLElement): boolean =>
	element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
/** Clicks synthesised from Enter or Space report no click count; keyboard navigation is instant. */
const fromPointer = (event: MouseEvent): boolean => event.detail > NO_CLICKS;
/** Tags a control with what it does, so keyboard focus can find it again after a rebuild. */
const focusable = <Element extends HTMLElement>(element: Element, key: string): Element => {
	element.setAttribute(FOCUS_KEY, key);
	return element;
};
const detailBody = (containerEl: HTMLElement): Option.Option<HTMLElement> =>
	Option.fromNullable(
		Array.from(containerEl.querySelectorAll<HTMLElement>('.tavern-detail-body'))[0],
	);
/** Whether the element scrolls its own content; an unstyled element (no window) counts as scrolling. */
const scrollsItself = (element: HTMLElement): boolean =>
	Option.fromNullable(element.ownerDocument.defaultView).pipe(
		Option.map((view) => view.getComputedStyle(element).overflowY),
		Option.match({
			onNone: () => true,
			onSome: (overflow) => overflow === 'auto' || overflow === 'scroll',
		}),
	);
const scrollingAncestor = (element: HTMLElement): Option.Option<HTMLElement> => {
	if (scrollsItself(element)) {
		return Option.some(element);
	}
	return Option.flatMap(Option.fromNullable(element.parentElement), scrollingAncestor);
};
/**
 * The element that scrolls the detail pane: its body in the two-pane layout, or the stacked
 * layout's scrolling container, which also holds Captain’s Log.
 */
/**
 * A drag of outside text over a text field, such as an open task editor: the field inserts it.
 * Tavern's own task drags carry its `application/x-tavern-` types, so they still move tasks.
 */
const isFieldTextDrag = (event: DragEvent): boolean =>
	Boolean((event.target as Partial<Element> | null)?.closest?.('input, textarea')) &&
	Array.from(event.dataTransfer?.types ?? []).every(
		(type) => !type.startsWith('application/x-tavern-'),
	);

const detailScroller = (containerEl: HTMLElement): Option.Option<HTMLElement> =>
	Option.map(detailBody(containerEl), (body) =>
		Option.getOrElse(scrollingAncestor(body), () => body),
	);
const DONE_SECTION_NAME = 'Done';
const TASK_ID_MIME = 'text/plain';
const QUEUE_KEY_MIME = 'application/x-tavern-queue-key';
const DAILY_SOURCE_MIME = 'application/x-tavern-daily-source';
const PROJECT_PATH_MIME = 'application/x-tavern-project-path';

type ResizeConfig = {
	/** A class the container takes once the divider has set a width. */
	activeClass?: string;
	cssVar: string;
	direction: ResizeDirection;
	/** Names the divider for assistive technology. */
	label: string;
	/** The widest the pane may be, measured when a drag starts. */
	max: () => number;
	min: number;
	/** Where the width the user sets is kept, so the pane opens at it next time. */
	setting: 'logWidth' | 'sidebarWidth';
};

type TavernViewDeps = {
	migrateProjects?: () => Promise<unknown>;
	createProject?: () => Promise<string>;
	ensureInbox?: () => Effect.Effect<void, { message: string }>;
	moveProject?: (sourcePath: string, folder: string) => Effect.Effect<string, { message: string }>;
	taskSearch?: TaskSearchClient;
	dailyLogs?: DailyLogController;
	saveSettings: () => Promise<void>;
	settings: TavernSettings;
	vault: ProjectVault;
};

type TaskTextEditorOptions = {
	/** What plain Enter on the resting text does instead of editing, as on a search result. */
	activate?: () => void;
	task?: ProjectBoardTask;
	sourcePath?: string;
	onSave?: (plan: TaskEditPlan) => Promise<void>;
	depth?: number;
};

type TavernViewState = {
	availableTasksCollapsed?: unknown;
	boardPage?: unknown;
	boardTaskKeys?: unknown;
	globalTaskQuery?: unknown;
	mode?: unknown;
	projectQuery?: unknown;
	selectedPath?: unknown;
	sidebarCollapsedSections?: unknown;
};

class TavernView extends ItemView {
	private dailyPane: DailyLogPane | undefined;
	private listEl: HTMLElement | undefined;
	/** The Focused strip, a row across the detail pane and Captain’s Log. */
	private focusedEl: HTMLElement | undefined;
	/** The stacked layout's sticky bar: navigation toggle and a jump to Captain’s Log. */
	private narrowBarEl: HTMLElement | undefined;
	/** Covers the page behind the navigation drawer; a click on it closes the drawer. */
	private scrimEl: HTMLElement | undefined;
	private dailyPanelEl: HTMLElement | undefined;
	/** Whether the navigation drawer was open at the last render, and its Escape scope. */
	private drawerShown = false;
	private drawerScope: Scope | null = null;
	private detailEl: HTMLElement | undefined;
	private detailFilterInput: HTMLInputElement | undefined;
	private refreshRevision = 0;
	/** The most recently started refresh; superseded refreshes wait for it. */
	private latestRefresh: Promise<void> = Promise.resolve();
	private dailyDay: string;
	private dailyQuery = '';
	private dragCleanup: (() => void) | null = null;
	/** The row drawing the current drop line, when it is not the row under the pointer. */
	private dropLineRow: HTMLElement | undefined;
	/** The focus-queue row being dragged, by its index in the queue as rendered. */
	private queueDragIndex: Option.Option<number> = Option.none();
	private projectDragPath: string | undefined;
	private projectMoveInFlight = false;
	private errorMessage: string | null = null;
	private library: ProjectLibrary = EMPTY_LIBRARY;
	private loading = true;
	private focusedFieldMigrated = false;
	private inboxError: string | null = null;
	private availableTasksCollapsed: boolean;
	private boardPage: TavernBoardPage = 'global';
	private globalTaskQuery = '';
	private focusQueueCollapsed = false;
	/** Completed rows still holding or leaving, during which the lists wait to redraw. */
	private completingRows = 0;
	private renderAfterCompletion = false;
	/** Where the last move or addition landed, highlighted once a render draws it. */
	private pendingLanding: Option.Option<Landing> = Option.none();
	/** The chevron a pointer toggle asked the next render to turn, by its focus key. */
	private pendingChevronTurn: Option.Option<string> = Option.none();
	private overlayScope: Scope | null = null;
	private editingScope: Scope | null = null;
	private restingTextScope: { editor: TaskTextEditor; scope: Scope } | null = null;
	private projectQuery = '';
	private query = '';
	private searchOverlayEl: HTMLElement | null = null;
	private searchOverlayOpen = false;
	private searchInput: HTMLInputElement | undefined;
	private searchResults: HTMLElement | undefined;
	private searchEvents: Component | undefined;
	private searchRowEvents: Component | undefined;
	private readonly searchEditors = new Set<TaskTextEditor>();
	private renderEvents: Component = this;
	private searchClient: TaskSearchClient | undefined;
	private searchAbort: AbortController | undefined;
	private searchSession = 0;
	private searchGeneration = 0;
	private searchRevision = 0;
	private searchLibrary: ProjectLibrary | undefined;
	private searchPreparation: Promise<unknown> = Promise.resolve();
	private searchTasks = new Map<string, ProjectBoardTask>();
	private searchPending = false;
	private searchRequestKey = '';
	private searchPresentationKey = '';
	private searchResult: SearchResult | undefined;
	private readonly libraryBuilder = createProjectLibraryBuilder();
	private readonly labels = new RowLabels(this.contentEl);
	private boardCache:
		| {
				library: ProjectLibrary;
				keys: string[];
				path: string;
				model: ReturnType<typeof createProjectBoardModel>;
		  }
		| undefined;
	private selectedPath = '';
	private sidebarCollapsedSections: Set<string>;
	private sidebarOpen = false;
	private closed = false;
	private readonly activeEditors = new Set<TaskTextEditor>();
	private readonly captureEditors = new Set<TaskTextEditor>();
	private readonly projectCaptures = new Map<
		string,
		{ form: HTMLElement; input: HTMLInputElement; editor: TaskTextEditor }
	>();
	private readonly pendingTaskReferences = new Set<{ projectPath: string; id: string }>();
	private contextMenuTask: { projectPath: string; id: string } | undefined;
	private readonly renderedTaskReferences = new Map<HTMLElement, ProjectBoardTask>();
	private taskMutationQueue = Promise.resolve();
	private taskReferencePruneScheduled = false;
	private dailyDragSource: { key: string; task: ProjectBoardTask } | undefined;
	private unsubscribeTaskReferences: (() => void) | undefined;
	private renderedDetailKey = '';
	private rowAnchor: Option.Option<{
		list: TaskRowList;
		task: ProjectBoardTask;
		top: number;
		tops: Map<string, number>;
	}> = Option.none();
	/** The rows of a reorder swap that are gliding into place, and when they started. */
	private swapGlide: Option.Option<{ glides: SwapGlide[]; startedAt: number }> = Option.none();
	/** The task each rendered row shows. */
	private rowTasks = new WeakMap<HTMLElement, { list: TaskRowList; task: ProjectBoardTask }>();
	/** A row as keyboard focus recognises it: its list, note, section and task text. */
	private readonly rowFocusIdentity = (row: HTMLElement): Option.Option<string> =>
		Option.map(Option.fromNullable(this.rowTasks.get(row)), ({ list, task }) =>
			JSON.stringify([list, task.projectPath, task.sectionName, task.text]),
		);
	private ancestryCache:
		| { ancestors: Map<string, ProjectBoardTask[]>; library: ProjectLibrary }
		| undefined;
	private readonly contextTarget = new ContextTarget(
		this.contentEl,
		taskRowsIn,
		this.rowFocusIdentity,
	);

	constructor(
		leaf: WorkspaceLeaf,
		private readonly deps: TavernViewDeps,
	) {
		super(leaf);
		this.dailyDay = deps.dailyLogs?.today() ?? '';
		this.availableTasksCollapsed = deps.settings.availableTasksCollapsed ?? false;
		this.sidebarCollapsedSections = new Set(deps.settings.sidebarCollapsedSections ?? []);
	}

	getViewType(): string {
		return TAVERN_VIEW_TYPE;
	}

	/** A failure notice under the configured app name, with the reason and a next step. */
	private notifyFailure(failed: string, reason: Option.Option<string>, nextStep: string): void {
		new Notice(noteFailureNotice(this.deps.settings.tavernName)(failed, reason, nextStep));
	}

	getDisplayText(): string {
		return this.deps.settings.tavernName;
	}

	getIcon(): string {
		return 'dice';
	}

	async onOpen(): Promise<void> {
		this.closed = false;
		this.unsubscribeTaskReferences?.();
		this.unsubscribeTaskReferences = this.deps.dailyLogs?.onTaskReferencesChanged?.(
			(path, mapping, kind) => {
				if (kind === 'project') {
					this.applyTaskReferences(path, mapping);
				}
			},
		);
		this.register(() => this.unsubscribeTaskReferences?.());
		this.dailyDay = this.deps.dailyLogs?.today() ?? '';
		try {
			await this.deps.dailyLogs?.syncAll?.();
		} catch (error) {
			this.notifyFailure(
				'update linked daily tasks',
				Option.some(errorMessage(error)),
				'Check the daily log folder in settings, then reopen Tavern.',
			);
		}
		this.register(this.contentEl.onWindowMigrated(() => this.dragCleanup?.()));
		// A cancelled drag or a drop outside a target can skip dragleave, so every cue clears when a drag ends.
		const clearCues = () => {
			clearDropCues(this.contentEl);
			this.dropLineRow = undefined;
		};
		this.registerDomEvent(this.contentEl, 'dragend', clearCues);
		this.registerDomEvent(this.contentEl, 'drop', clearCues, { capture: true });
		// Sections and rows take drops to move tasks; outside text over a text field never reaches
		// them, so they cannot cancel it and the field inserts the text.
		const leaveTextToField = (event: DragEvent) => {
			if (isFieldTextDrag(event)) {
				event.stopPropagation();
			}
		};
		this.registerDomEvent(this.contentEl, 'dragover', leaveTextToField, { capture: true });
		this.registerDomEvent(this.contentEl, 'drop', leaveTextToField, { capture: true });
		this.renderShell();
		await this.refreshProjects();
	}

	async onClose(): Promise<void> {
		// eslint-disable-next-line eslint/no-underscore-dangle
		// eslint-disable-next-line eslint/no-underscore-dangle
		this.closed = true;
		this.searchAbort?.abort();
		this.unsubscribeTaskReferences?.();
		this.unsubscribeTaskReferences = undefined;
		// Closing must not wait indefinitely for vault I/O; pending saves still report through their callbacks.
		// eslint-disable-next-line promise/prefer-await-to-then
		void this.finishTaskEditing().catch(() => {});
		this.closeSearchOverlay(false);
		this.popDrawerScope();
		await this.searchClient?.dispose();
		this.searchClient = undefined;
		for (const editor of this.activeEditors) {
			editor.dispose();
		}
		this.activeEditors.clear();
		for (const editor of this.captureEditors) {
			editor.dispose();
		}
		this.captureEditors.clear();
		this.projectCaptures.clear();
		this.popTaskEditingScope();
		this.dropRestingTextScope();
		if (this.dailyPane) {
			this.removeChild(this.dailyPane);
			this.dailyPane = undefined;
		}
		this.listEl = undefined;
		this.detailEl = undefined;
		this.detailFilterInput = undefined;
		this.refreshRevision += 1;
		this.popSearchOverlayScope();
		this.dragCleanup?.();
		this.dragCleanup = null;
	}

	getState(): Record<string, unknown> {
		return {
			...super.getState(),
			availableTasksCollapsed: this.availableTasksCollapsed,
			boardPage: this.boardPage,
			globalTaskQuery: this.globalTaskQuery,
			projectQuery: this.projectQuery,
			selectedPath: this.selectedPath,
			sidebarCollapsedSections: [...this.sidebarCollapsedSections],
			boardTaskKeys: this.deps.settings.boardTaskKeys,
		};
	}

	async setState(state: TavernViewState, result: { history: boolean }): Promise<void> {
		await super.setState(state, result);
		if (typeof state.selectedPath === 'string') {
			this.selectedPath = state.selectedPath;
		}
		// Older workspaces stored project-only views as note mode.
		if (state.mode === 'note') {
			this.boardPage = 'project';
		} else {
			this.boardPage = parseBoardPage(state.boardPage) ?? this.boardPage;
		}
		if (typeof state.globalTaskQuery === 'string') {
			this.globalTaskQuery = state.globalTaskQuery;
		}
		if (typeof state.projectQuery === 'string') {
			this.projectQuery = state.projectQuery;
		}
		if (typeof state.availableTasksCollapsed === 'boolean') {
			this.availableTasksCollapsed = state.availableTasksCollapsed;
			this.deps.settings.availableTasksCollapsed = state.availableTasksCollapsed;
		}
		if (Array.isArray(state.sidebarCollapsedSections)) {
			this.sidebarCollapsedSections = new Set(
				state.sidebarCollapsedSections.filter((item): item is string => typeof item === 'string'),
			);
		}
		if (Array.isArray(state.boardTaskKeys)) {
			this.deps.settings.boardTaskKeys = state.boardTaskKeys.filter(
				(item): item is string => typeof item === 'string',
			);
		}
		await this.refreshProjects();
	}

	// One-liner helper to encapsulate boardTaskKeys assign + awaited save (used from prune site for consistency with peer await-save sites).
	// Full centralization of the 8+ direct mutation sites (toggle, add/remove/reorder selection, edit reconcile, delete filter, etc.) is out of scope for this mini-pass.
	private async updateBoardTaskKeys(next: string[]): Promise<void> {
		this.deps.settings.boardTaskKeys = next;
		await this.deps.saveSettings();
	}

	/**
	 * Reloads the library and rebuilds the panes. A call that a newer refresh supersedes resolves
	 * only once that newer refresh has rendered, so callers (and the row anchor of the action that
	 * caused it) see the rebuilt pane.
	 */
	refreshProjects(): Promise<void> {
		const refresh = this.refreshProjectsNow();
		this.latestRefresh = refresh;
		return refresh;
	}

	private async refreshProjectsNow(): Promise<void> {
		/* c8 ignore next -- closed guard; prevents post-onClose async from prior refresh/render/mutations (L4); mirrors inactive resize guards + c8 pattern */
		// eslint-disable-next-line eslint/no-underscore-dangle, curly
		if (this.closed) {
			return;
		}
		if (this.hasInlineEditors()) {
			await this.dailyPane?.refresh();
			return;
		}
		const revision = ++this.refreshRevision;
		this.errorMessage = null;

		if (!this.focusedFieldMigrated) {
			this.focusedFieldMigrated = true;
			await this.deps.migrateProjects?.();
		}

		this.inboxError = Exit.match(
			await Effect.runPromiseExit(this.deps.ensureInbox?.() ?? Effect.void),
			{
				onFailure: (cause) => failureMessage(cause),
				onSuccess: () => null,
			},
		);

		const exit = await Effect.runPromiseExit(
			loadVaultProjectLibrary(
				this.deps.vault,
				this.deps.settings.projectFolders,
				this.libraryBuilder,
			),
		);

		if (this.closed) {
			return;
		}
		if (revision !== this.refreshRevision) {
			await this.latestRefresh;
			return;
		}

		if (this.hasInlineEditors()) {
			return;
		}

		if (Exit.isFailure(exit)) {
			const failed = failureNotice(this.deps.settings.tavernName)(
				'load project notes',
				Option.none(),
				'Check the project folders in settings, then refresh.',
			);
			if (this.activeEditors.size > 0) {
				new Notice(failed);
				return;
			}
			this.library = EMPTY_LIBRARY;
			this.errorMessage = failed;
			this.loading = false;
			this.renderShell();
			new Notice(this.errorMessage);
			return;
		}

		this.library = exit.value;
		this.prepareTaskSearch();

		// Always prune stale boardTaskKeys on refresh (after any mutation or external edit). Uses Map/filter-equivalent logic (like selectedProjectTasks) to drop keys no longer resolving to live tasks post-renumber (text/line/section changes baked in createTaskId). Prevents bloat and surprise drops from persisted focus queue. Migration for text edits (see editTask) re-inserts surviving keys after prune.
		/* c8 ignore next -- prune + migration branches exercised in integration but add branch coverage here; core paths covered */
		const tasks = projectTasks(this.library);
		const completedTreeKeys = new Set<string>();
		for (const project of this.library.projects) {
			for (const section of project.note.sections) {
				let completedDepth: number | undefined = undefined;
				for (const task of section.tasks) {
					const depth = indentWidth(task.indent);
					if (completedDepth !== undefined && depth <= completedDepth) {
						completedDepth = undefined;
					}
					if (task.checked && completedDepth === undefined) {
						completedDepth = depth;
					}
					if (completedDepth !== undefined) {
						completedTreeKeys.add(`${project.path}::${task.id}`);
					}
				}
			}
		}
		const currentTaskKeys = new Set(
			tasks.filter((task) => !task.checked).map((task) => taskSelectionKey(task)),
		);
		const originalBoardTaskKeys = this.deps.settings.boardTaskKeys;
		const prunedBoardTaskKeys = originalBoardTaskKeys.filter(
			(key) => currentTaskKeys.has(key) && !completedTreeKeys.has(key),
		);
		// A project note being moved by Tavern is briefly absent; its queue keys are remapped once the move lands.
		if (!this.projectMoveInFlight && prunedBoardTaskKeys.length !== originalBoardTaskKeys.length) {
			await this.updateBoardTaskKeys(prunedBoardTaskKeys);
		}

		if (this.closed) {
			return;
		}
		if (revision !== this.refreshRevision) {
			await this.latestRefresh;
			return;
		}

		// only override selectedPath if current is absent/invalid in fresh library (preserve setState/UI selections; reconcile external delete only)
		if (this.boardPage === 'project') {
			if (
				!this.selectedPath ||
				!this.library.projects.some((proj) => proj.path === this.selectedPath)
			) {
				this.selectedPath = this.selectedProject()?.path ?? this.library.projects[0]?.path ?? '';
			}
		}
		this.loading = false;
		this.renderShell();
	}

	private renderShell(animateDetail = false): void {
		/* c8 ignore next -- closed guard; prevents post-onClose async from prior refresh/render/mutations (L4); mirrors inactive resize guards + c8 pattern */
		// eslint-disable-next-line eslint/no-underscore-dangle, curly
		if (this.closed) {
			return;
		}
		if (this.hasInlineEditors()) {
			return;
		}
		// A completed row is still leaving; the lists redraw once it has gone.
		if (this.completingRows > 0) {
			this.renderAfterCompletion = true;
			return;
		}
		if (this.searchOverlayOpen) {
			this.renderSearchOverlay();
			return;
		}
		this.dragCleanup?.();
		if (!this.listEl || !this.detailEl || !this.focusedEl || !this.narrowBarEl) {
			this.contentEl.empty();
			this.listEl = this.contentEl.createDiv('tavern-panel tavern-panel-list');
			this.createResizeHandle(this.contentEl, this.listEl, LIST_RESIZE);
			this.scrimEl = this.contentEl.createDiv('tavern-drawer-scrim');
			this.registerDomEvent(this.scrimEl, 'click', () => this.closeDrawer());
			this.narrowBarEl = this.contentEl.createDiv('tavern-narrow-bar');
			this.focusedEl = this.contentEl.createDiv('tavern-focused-projects');
			this.detailEl = this.contentEl.createDiv('tavern-panel tavern-panel-detail');
		}
		this.contentEl.addClass('tavern-container');
		this.contentEl.removeClass('is-sidebar-open');
		if (this.sidebarOpen) {
			this.contentEl.addClass('is-sidebar-open');
		}

		const { listEl, detailEl } = this;
		detailEl.removeClass('is-entering');
		if (animateDetail) {
			detailEl.addClass('is-entering');
		}

		this.renderList(listEl, () => {
			this.renderDetail(detailEl);
		});
		this.renderNarrowBar(this.narrowBarEl);
		this.renderFocusedProjects(this.focusedEl);
		this.renderDetail(detailEl);
		if (this.deps.dailyLogs) {
			if (!this.dailyPane) {
				this.renderDailyLog();
			} else {
				void this.dailyPane.refresh();
			}
		}
		this.syncDrawer(listEl);
		// A pane can draw twice in one render; every drawing of the toggled chevron turns.
		this.pendingChevronTurn = Option.none();
		this.showLanding();
	}

	/** Highlights where an item lands once a render within the next moment draws it. */
	private landAfterRender(find: Landing['find'], reveal = false): void {
		this.pendingLanding = Option.some({
			animation: 'tavern-landed',
			cls: 'is-landed',
			duration: LANDED_MS,
			find,
			landedAt: Option.none(),
			reveal,
			until: Date.now() + LANDING_WINDOW_MS,
		});
	}

	/** Shows a failed write on its task's row with an error tint and a nudge, once a render draws it. */
	private markWriteFailed(task: { projectPath: string; id: string }): void {
		this.pendingLanding = Option.some({
			animation: 'tavern-write-failed',
			cls: 'is-write-failed',
			duration: WRITE_FAILED_MS,
			find: (root) =>
				Option.fromNullable(
					taskRowsIn(root).find((row) =>
						Option.match(Option.fromNullable(this.rowTasks.get(row)), {
							onNone: () => false,
							onSome: (entry) =>
								entry.task.projectPath === task.projectPath && entry.task.id === task.id,
						}),
					),
				),
			landedAt: Option.none(),
			reveal: false,
			until: Date.now() + LANDING_WINDOW_MS,
		});
	}

	/** How a failure notice names a task the board knows. */
	private subjectOf(task: { projectPath: string; id: string } | undefined): string {
		return taskSubject(
			Option.fromNullable(task).pipe(
				Option.flatMap((known) =>
					Option.fromNullable(this.findBoardTask(known.projectPath, known.id)),
				),
				Option.map((found) => plainTaskText(found.text)),
			),
		);
	}

	/** Highlights a pending landing's destination if this render drew it, and keeps it lit through redraws. */
	private showLanding(): void {
		const now = Date.now();
		this.pendingLanding = Option.flatMap(this.pendingLanding, (landing) =>
			Option.map(landingElapsed(now, landing), (elapsed) =>
				Option.match(
					Option.filter(landing.find(this.contentEl), (element) => !element.hasClass(landing.cls)),
					{
						onNone: () => landing,
						onSome: (element) => {
							landOn(
								element,
								{ ...landing, reveal: landing.reveal && Option.isNone(landing.landedAt) },
								elapsed,
							);
							return {
								...landing,
								landedAt: Option.orElse(landing.landedAt, () => Option.some(now)),
							};
						},
					},
				),
			),
		);
	}

	/** Finds a task's row in one of `lists` by its note and text, which a move keeps. */
	private taskRowLanding(
		lists: readonly TaskRowList[],
		task: { projectPath: string; text: string },
	): Landing['find'] {
		return (root) =>
			Option.fromNullable(
				taskRowsIn(root).find((row) =>
					Option.match(Option.fromNullable(this.rowTasks.get(row)), {
						onNone: () => false,
						onSome: (entry) =>
							lists.includes(entry.list) &&
							entry.task.projectPath === task.projectPath &&
							entry.task.text === task.text,
					}),
				),
			);
	}

	/** Finds the focus queue row of a queued task by its selection key. */
	private queueRowLanding(key: string): Landing['find'] {
		return (root) =>
			Option.fromNullable(
				taskRowsIn(root).find((row) =>
					Option.match(Option.fromNullable(this.rowTasks.get(row)), {
						onNone: () => false,
						onSome: (entry) => entry.list === 'focus' && taskSelectionKey(entry.task) === key,
					}),
				),
			);
	}

	/** Finds a project's sidebar card. */
	private cardLanding(path: string): Landing['find'] {
		return (root) =>
			Option.fromNullable(
				Array.from(root.querySelectorAll<HTMLElement>('.tavern-skill-card')).find(
					(card) => card.getAttribute(FOCUS_KEY) === `card:${path}`,
				),
			);
	}

	/** Finds a task's copy in Captain's Log by its text. */
	private logRowLanding(text: string): Landing['find'] {
		const shown = plainTaskText(text).trim();
		return (root) =>
			Option.fromNullable(
				Array.from(root.querySelectorAll<HTMLElement>('.tavern-daily-task')).find(
					(row) => row.querySelector('.tavern-editable-task-text')?.textContent?.trim() === shown,
				),
			);
	}

	/** The sticky bar of the stacked layout: the navigation toggle, then a jump to the log. */
	private renderNarrowBar(bar: HTMLElement): void {
		const focus = captureFocus(bar, this.rowFocusIdentity);
		bar.empty();
		this.renderSidebarToggle(bar);
		if (this.deps.dailyLogs) {
			const jump = focusable(bar.createEl('button', { cls: 'tavern-jump-log' }), 'jump-log');
			setIcon(jump.createSpan('tavern-jump-log-icon'), 'notebook-pen');
			const text = jump.createSpan({ text: 'Captain’s Log' });
			this.labels.label(jump, ['Jump to', text]);
			this.renderEvents.registerDomEvent(jump, 'click', () => {
				this.dailyPanelEl?.scrollIntoView({ block: 'start' });
			});
		}
		restoreFocus(bar, focus, this.rowFocusIdentity);
	}

	/** Whether the sidebar is drawn as a drawer over the page rather than docked beside it. */
	private drawerIsOverlay(listEl: HTMLElement): boolean {
		return Option.fromNullable(listEl.ownerDocument.defaultView).pipe(
			Option.map((view) => view.getComputedStyle(listEl).position === 'absolute'),
			Option.getOrElse(() => true),
		);
	}

	/**
	 * The open navigation drawer is modal: the page behind it is inert, Escape closes it, focus
	 * moves into it on open and back to the navigation toggle on close.
	 */
	private syncDrawer(listEl: HTMLElement): void {
		const modal = this.sidebarOpen && this.drawerIsOverlay(listEl);
		for (const panel of Array.from(this.contentEl.children) as HTMLElement[]) {
			if (panel !== listEl && panel !== this.scrimEl && panel !== this.searchOverlayEl) {
				panel.inert = modal;
			}
		}
		if (this.sidebarOpen && !this.drawerShown) {
			this.drawerShown = true;
			// The stacked layout scrolls the whole view; the drawer opens over what is on screen.
			this.contentEl.style.setProperty('--tavern-drawer-top', `${this.contentEl.scrollTop}px`);
			this.pushDrawerScope();
			const cards = Array.from(listEl.querySelectorAll<HTMLElement>('.tavern-skill-card'));
			Option.map(
				Option.fromNullable(cards.find((card) => card.hasClass('is-selected')) ?? cards[0]),
				(card) => card.focus({ preventScroll: true }),
			);
		} else if (!this.sidebarOpen && this.drawerShown) {
			this.drawerShown = false;
			this.popDrawerScope();
			const active = this.contentEl.ownerDocument.activeElement;
			// Focus left inside the closed drawer, or nowhere, returns to the toggle that opened it.
			if (!active || listEl.contains(active) || !this.contentEl.contains(active)) {
				const toggles = Array.from(
					this.contentEl.querySelectorAll<HTMLElement>('.tavern-sidebar-toggle'),
				);
				Option.map(
					Option.fromNullable(toggles.find((toggle) => toggle.offsetParent !== null)),
					(toggle) => toggle.focus({ preventScroll: true }),
				);
			}
		}
	}

	private closeDrawer(): void {
		if (this.sidebarOpen) {
			this.sidebarOpen = false;
			this.renderShell();
		}
	}

	private pushDrawerScope(): void {
		const scope = new Scope(this.app.scope);
		scope.register(null, 'Escape', (event) => {
			event.preventDefault();
			this.closeDrawer();
			return false;
		});
		this.app.keymap.pushScope(scope);
		this.drawerScope = scope;
	}

	private popDrawerScope(): void {
		if (this.drawerScope) {
			this.app.keymap.popScope(this.drawerScope);
			this.drawerScope = null;
		}
	}

	/** A window that grows past the drawer breakpoint docks the sidebar again. */
	onResize(): void {
		if (this.sidebarOpen && this.listEl && !this.drawerIsOverlay(this.listEl)) {
			this.closeDrawer();
		}
	}

	private renderDailyLog(): void {
		const controller = this.deps.dailyLogs;
		if (!controller) {
			return;
		}
		this.contentEl.addClass('tavern-has-daily-log');
		const panel = this.contentEl.createDiv('tavern-panel tavern-daily-panel');
		this.dailyPanelEl = panel;
		// The divider between the detail pane and the log drags like the sidebar's.
		this.createResizeHandle(this.contentEl, panel, {
			activeClass: 'has-log-width',
			cssVar: '--tavern-log-width',
			direction: 'against-pointer',
			label: 'Resize Captain’s Log',
			max: () => ((this.detailEl?.offsetWidth ?? 0) + panel.offsetWidth) * LOG_MAX_SHARE,
			min: LOG_MIN_WIDTH,
			setting: 'logWidth',
		}).addClass('tavern-log-resize-handle');
		this.dailyPane = this.addChild(
			new DailyLogPane(panel, controller, {
				appName: () => this.deps.settings.tavernName,
				landInLog: (text) => this.landAfterRender(this.logRowLanding(text), true),
				onRendered: () => this.showLanding(),
				day: this.dailyDay,
				query: this.dailyQuery,
				onStateChange: ({ day, query }) => {
					this.dailyDay = day;
					this.dailyQuery = query;
				},
				onChanged: () => this.refreshProjects(),
				projectTaskFromDrop: (event) => {
					const key = event.dataTransfer?.getData(DAILY_SOURCE_MIME) ?? '';
					if (key && key === this.dailyDragSource?.key) {
						return this.dailyDragSource.task;
					}
					return this.taskFromSelectionKey(key);
				},
				isEditing: () => this.hasInlineEditors(),
				backlogProjectPath: () => {
					if (this.boardPage === 'project') {
						return this.selectedProject()?.path;
					}
					return undefined;
				},
				finishEditing: async () => {
					await this.finishTaskEditing();
					await this.taskMutationQueue;
				},
				renderTaskText: (container, text, options) =>
					this.renderEditableTaskText(container, text, options),
				labelControl: (element, parts) => this.labels.label(element, parts),
				renderText: (container, text, path) => this.renderInlineTaskMarkdown(container, text, path),
				projectTitle: (path) =>
					this.library.projects.find((project) => project.path === path)?.title ??
					(path.split('/').at(-1) ?? path).replace(/\.md$/, ''),
				refreshLinks: (container, path) => {
					container.querySelectorAll<HTMLElement>('.tavern-internal-link').forEach((link) => {
						this.updateInternalLinkState(link, link.getAttribute('data-href') ?? '', path);
					});
				},
				bindCapture: (row, input, onSave) => this.bindTaskCapture(row, input, onSave),
			}),
		);
		void this.dailyPane.refresh();
	}

	private renderList(containerEl: HTMLElement, onQueryChange: () => void): void {
		const focus = captureFocus(containerEl, this.rowFocusIdentity);
		// The rail keeps its scroll through a rebuild, and the card or header that was clicked
		// stays under the pointer even when a collapsing section shortens the rail.
		const { scrollTop } = containerEl;
		const anchorTop = this.focusedTopIn(containerEl);
		containerEl.empty();
		containerEl.addClass('tavern-list');

		const brand = containerEl.createDiv('tavern-app-name');
		setIcon(brand.createSpan('tavern-app-icon'), 'sparkles');
		brand.createEl('h1', { cls: 'tavern-app-title', text: this.deps.settings.tavernName });
		this.renderSearch(containerEl);
		const itemsEl = containerEl.createEl('nav', { cls: 'tavern-list-items' });
		this.labels.label(itemsEl, ['Projects']);
		this.renderListItems(itemsEl);
		this.renderNewProjectButton(containerEl);
		restoreFocus(containerEl, focus, this.rowFocusIdentity);
		containerEl.scrollTop = scrollTop;
		const target = Option.match(Option.all([anchorTop, this.focusedTopIn(containerEl)]), {
			onNone: () => scrollTop,
			onSome: ([before, after]) => anchoredScrollTop(containerEl.scrollTop, before, after),
		});
		// Space below the cards lets the rail keep the target even after it got shorter.
		const slack = scrollSlack(target, containerEl.scrollHeight, containerEl.clientHeight);
		if (slack > 0) {
			itemsEl.style.setProperty('margin-bottom', `${slack}px`);
		}
		containerEl.scrollTop = target;
		onQueryChange();
	}

	/** The viewport top of the focused element inside a container, if focus is there. */
	private focusedTopIn(containerEl: HTMLElement): Option.Option<number> {
		return Option.fromNullable(containerEl.ownerDocument.activeElement).pipe(
			Option.filter((active) => active !== containerEl && containerEl.contains(active)),
			Option.map((active) => active.getBoundingClientRect().top),
		);
	}

	private renderNewProjectButton(containerEl: HTMLElement): void {
		if (!this.deps.createProject) {
			return;
		}
		const button = focusable(
			containerEl.createEl('button', { cls: 'tavern-new-project' }),
			'new-project',
		);
		setIcon(button.createSpan('tavern-new-project-icon'), 'plus');
		button.createSpan({ text: 'New project' });
		this.renderEvents.registerDomEvent(button, 'click', (event) => {
			void this.createProject(fromPointer(event));
		});
	}

	private async createProject(animateDetail: boolean): Promise<void> {
		const create = this.deps.createProject;
		if (!create) {
			return;
		}
		const exit = await Effect.runPromiseExit(
			Effect.tryPromise({
				catch: errorMessage,
				try: create,
			}),
		);
		if (this.closed) {
			return;
		}
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				'create a project',
				Cause.failureOption(exit.cause),
				'Check the project template in settings, then try again.',
			);
			return;
		}
		await this.refreshProjects();
		if (this.library.projects.some((project) => project.path === exit.value)) {
			this.boardPage = 'project';
			this.selectedPath = exit.value;
			this.projectQuery = '';
			this.renderShell(animateDetail);
		}
	}

	private renderFocusedProjects(strip: HTMLElement): void {
		const focus = captureFocus(strip, this.rowFocusIdentity);
		strip.empty();
		const focused = this.library.projects.filter((project) => project.focused);
		// Without focused projects the row collapses, and both pane titles still line up.
		strip.hidden = focused.length === 0 || Boolean(this.errorMessage);
		if (focused.length === 0) {
			return;
		}
		const label = strip.createSpan('tavern-focused-label');
		setIcon(label.createSpan('tavern-focused-star'), 'star');
		label.createSpan({ text: 'Focused' });
		for (const project of focused) {
			const chip = focusable(
				strip.createEl('button', { cls: 'tavern-focused-chip', text: project.title }),
				`chip:${project.path}`,
			);
			this.tooltipWhenClipped(chip, chip, project.title);
			if (this.boardPage === 'project' && project.path === this.selectedPath) {
				chip.addClass('is-selected');
				// Like the sidebar card, the chip of the open project marks the current page.
				chip.setAttribute('aria-current', 'page');
			}
			this.renderEvents.registerDomEvent(chip, 'click', (event) => {
				const animateDetail =
					fromPointer(event) &&
					(this.boardPage !== 'project' || this.selectedPath !== project.path);
				if (this.selectedPath !== project.path || this.boardPage === 'inbox') {
					this.projectQuery = '';
				}
				this.boardPage = 'project';
				this.selectedPath = project.path;
				this.renderShell(animateDetail);
			});
		}
		restoreFocus(strip, focus, this.rowFocusIdentity);
	}

	private renderListItems(itemsEl: HTMLElement): void {
		if (this.loading) {
			itemsEl.createDiv({ cls: 'tavern-list-empty', text: 'Loading projects…' });
			return;
		}

		const model = this.boardModel();
		this.renderGlobalQueueCard(itemsEl, model.visibleProjects);
		this.renderInboxCard(itemsEl);

		if (model.visibleProjects.length === 0) {
			itemsEl.createDiv({ cls: 'tavern-list-empty', text: 'No project notes found.' });
			return;
		}

		const sections = sidebarProjectSections(
			model.visibleProjects,
			(this.deps.vault.getAllFolders?.() ?? []).map((folder) => folder.path),
			this.deps.settings.projectFolders,
		);
		for (const section of sections) {
			const sectionEl = itemsEl.createDiv('tavern-sidebar-section');
			this.registerProjectDropTarget(sectionEl, section);
			const collapsed = this.sidebarCollapsedSections.has(section.title);
			if (collapsed) {
				sectionEl.addClass('is-collapsed');
			}
			const header = focusable(
				sectionEl.createEl('button', {
					cls: 'tavern-sidebar-section-header',
					attr: { 'aria-expanded': String(!collapsed) },
				}),
				`section:${section.title}`,
			);
			this.renderEvents.registerDomEvent(header, 'click', (event) => {
				this.turnChevronOnRender(`section:${section.title}`, event);
				this.toggleSidebarSection(section.title);
			});
			const sectionTitle = header.createSpan({
				cls: 'tavern-sidebar-section-title',
				text: section.title,
			});
			// Named by its visible title, so hovering it shows no tooltip; aria-expanded gives the state.
			this.labels.label(header, [sectionTitle, 'projects']);
			header.createSpan({
				cls: 'tavern-sidebar-section-count',
				text: section.projects.length.toString(),
			});
			this.drawChevron(
				header.createSpan('tavern-sidebar-section-chevron'),
				`section:${section.title}`,
				!collapsed,
			);
			if (!collapsed) {
				for (const project of section.projects) {
					this.renderProjectCard(sectionEl, project);
				}
			}
		}
	}

	/**
	 * A pointer toggle turns the chevron the next render draws for `key`; a keyboard toggle, or one
	 * under reduced motion, shows the new angle at once.
	 */
	private turnChevronOnRender(key: string, event: MouseEvent): void {
		const reduced = event.view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
		this.pendingChevronTurn = Option.liftPredicate(key, () => fromPointer(event) && !reduced);
	}

	/** One down chevron, which CSS turns to the right while collapsed; it turns if a pointer asked. */
	private drawChevron(icon: HTMLElement, key: string, expanded: boolean): void {
		setIcon(icon, 'chevron-down');
		Option.map(
			Option.filter(this.pendingChevronTurn, (pending) => pending === key),
			() => {
				const [from, to] = chevronTurn(expanded);
				Option.map(
					Option.fromNullable(icon.querySelector('svg')).pipe(
						Option.filter((svg) => typeof svg.animate === 'function'),
					),
					(svg) =>
						svg.animate([{ rotate: from }, { rotate: to }], {
							duration: CHEVRON_TURN_MS,
							easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
						}),
				);
			},
		);
	}

	private toggleSidebarSection(title: string): void {
		if (this.sidebarCollapsedSections.has(title)) {
			this.sidebarCollapsedSections.delete(title);
		} else {
			this.sidebarCollapsedSections.add(title);
		}
		this.deps.settings.sidebarCollapsedSections = [...this.sidebarCollapsedSections];
		void this.deps.saveSettings();
		this.renderShell();
	}

	private makeProjectCardDraggable(card: HTMLElement, project: ProjectSummary): void {
		card.draggable = true;
		this.renderEvents.registerDomEvent(card, 'dragstart', (event) => {
			this.projectDragPath = project.path;
			card.addClass('is-dragging-project');
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = 'move';
				event.dataTransfer.setData(PROJECT_PATH_MIME, project.path);
			}
		});
		this.renderEvents.registerDomEvent(card, 'dragend', () => {
			this.projectDragPath = undefined;
			card.removeClass('is-dragging-project');
		});
	}

	/** Dropping an inbox task on a sidebar project sends its tree to that project's Backlog. */
	private registerInboxTaskDropTarget(card: HTMLElement, project: ProjectSummary): void {
		const inboxTransfer = (event: DragEvent): Option.Option<DataTransfer> =>
			Option.fromNullable(event.dataTransfer).pipe(
				Option.filter((transfer) => transfer.types.includes(INBOX_TASK_MIME)),
			);
		const ignore = (): void => undefined;
		this.renderEvents.registerDomEvent(card, 'dragover', (event) => {
			Option.match(inboxTransfer(event), {
				onNone: ignore,
				onSome: (transfer) => {
					event.stopPropagation();
					transfer.dropEffect = 'move';
					this.markDropTarget(event, card);
				},
			});
		});
		this.renderEvents.registerDomEvent(card, 'dragleave', (event) => {
			if (!card.contains(event.relatedTarget as Node | null)) {
				this.clearDropTarget(card);
			}
		});
		this.renderEvents.registerDomEvent(card, 'drop', (event) => {
			Option.match(inboxTransfer(event), {
				onNone: ignore,
				onSome: (transfer) => {
					event.preventDefault();
					event.stopPropagation();
					this.clearDropTarget(card);
					this.listEl?.removeClass('is-receiving-task');
					Option.match(inboxTaskBySelectionKey(this.library, transfer.getData(INBOX_TASK_MIME)), {
						onNone: ignore,
						onSome: (task) => void this.moveInboxTaskToProject(task, project.path),
					});
				},
			});
		});
	}

	private registerProjectDropTarget(sectionEl: HTMLElement, section: SidebarProjectSection): void {
		const accepts = (sourcePath: string | undefined): sourcePath is string =>
			sourcePath !== undefined && Option.isSome(projectMoveFolder(sourcePath, section.folderPaths));
		this.renderEvents.registerDomEvent(sectionEl, 'dragover', (event) => {
			const carriesProject = event.dataTransfer?.types.includes(PROJECT_PATH_MIME) ?? false;
			if (!carriesProject || !accepts(this.projectDragPath)) {
				return;
			}
			if (event.dataTransfer) {
				event.dataTransfer.dropEffect = 'move';
			}
			this.markDropTarget(event, sectionEl);
		});
		this.renderEvents.registerDomEvent(sectionEl, 'dragleave', (event) => {
			if (!sectionEl.contains(event.relatedTarget as Node | null)) {
				this.clearDropTarget(sectionEl);
			}
		});
		this.renderEvents.registerDomEvent(sectionEl, 'drop', (event) => {
			this.clearDropTarget(sectionEl);
			this.projectDragPath = undefined;
			// Trust only the path this drag carries; a re-render mid-drag can leave stale view state.
			const sourcePath = event.dataTransfer?.getData(PROJECT_PATH_MIME) || undefined;
			if (!accepts(sourcePath)) {
				return;
			}
			event.preventDefault();
			void this.moveProjectToSection(sourcePath, section);
		});
	}

	private async moveProjectToSection(
		sourcePath: string,
		section: SidebarProjectSection,
	): Promise<void> {
		const move = this.deps.moveProject;
		const folder = projectMoveFolder(sourcePath, section.folderPaths);
		if (!move || Option.isNone(folder)) {
			return;
		}
		this.projectMoveInFlight = true;
		const exit = await Effect.runPromiseExit(
			move(sourcePath, folder.value).pipe(
				Effect.tap((targetPath) => {
					if (this.selectedPath === sourcePath) {
						this.selectedPath = targetPath;
					}
					this.landAfterRender(this.cardLanding(targetPath), true);
					return Effect.tryPromise({
						catch: () => ({ message: 'The note moved, but the focus queue could not be saved.' }),
						try: () =>
							this.updateBoardTaskKeys(
								remapProjectTaskKeys(this.deps.settings.boardTaskKeys, sourcePath, targetPath),
							),
					});
				}),
			),
		);
		this.projectMoveInFlight = false;
		if (this.closed) {
			return;
		}
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				'move the project',
				Option.map(Cause.failureOption(exit.cause), (failure) => failure.message),
				'Check the note and the destination folder, then try again.',
			);
		}
		await this.refreshProjects();
	}

	private renderSearch(containerEl: HTMLElement): void {
		const searchContainer = containerEl.createDiv('tavern-search');
		setIcon(searchContainer.createSpan('tavern-search-icon'), 'search');
		const input = focusable(
			searchContainer.createEl('input', {
				cls: 'tavern-search-input',
				placeholder: 'Search tasks…',
				type: 'text',
				value: this.query,
			}),
			'sidebar-search',
		);
		// A labelledby name: an aria-label would echo the placeholder as a hover tooltip.
		this.labels.label(input, ['Search tasks']);
		// Focus alone never opens search, so Tab can pass through the sidebar.
		this.renderEvents.registerDomEvent(input, 'click', () => {
			this.openSearchOverlay();
		});
		this.renderEvents.registerDomEvent(input, 'input', () => {
			this.query = input.value;
			this.openSearchOverlay();
		});
		this.renderEvents.registerDomEvent(input, 'keydown', (event) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopImmediatePropagation();
				event.stopPropagation();
				this.closeSearchOverlay();
			} else if (event.key === 'ArrowDown' || event.key === 'Enter') {
				event.preventDefault();
				this.openSearchOverlay();
			}
		});
	}

	private openSearchOverlay(): void {
		if (!this.searchOverlayOpen) {
			this.searchSession += 1;
		}
		this.searchOverlayOpen = true;
		this.pushSearchOverlayScope();
		this.renderSearchOverlay();
	}

	openTaskSearch(): void {
		this.openSearchOverlay();
	}

	private closeSearchOverlay(rerenderShell = true): void {
		const editors = [...this.searchEditors].filter((editor) => this.activeEditors.has(editor));
		if (!this.closed && editors.length > 0) {
			const { searchSession: session, query } = this;
			void (async () => {
				try {
					await Promise.all(editors.map((editor) => editor.commit()));
				} catch {
					return;
				}
				if (!this.closed && this.searchSession === session && this.query === query) {
					this.closeSearchOverlay(rerenderShell);
				}
			})();
			return;
		}
		const shouldRerender = rerenderShell && (this.searchOverlayOpen || this.query.length > 0);
		const wasOpen = this.searchOverlayOpen;
		this.searchOverlayOpen = false;
		this.setBoardInert(false);
		this.searchSession += 1;
		this.searchGeneration += 1;
		this.searchAbort?.abort();
		this.searchAbort = undefined;
		this.searchRequestKey = '';
		this.searchPresentationKey = '';
		this.searchResult = undefined;
		this.searchPending = false;
		this.searchInput = undefined;
		this.searchResults = undefined;
		if (this.searchRowEvents) {
			this.removeChild(this.searchRowEvents);
			this.searchRowEvents = undefined;
		}
		if (this.searchEvents) {
			this.removeChild(this.searchEvents);
			this.searchEvents = undefined;
		}
		this.query = '';
		this.searchOverlayEl?.remove();
		this.searchOverlayEl = null;
		this.popSearchOverlayScope();
		if (shouldRerender) {
			this.renderShell();
		}
		// Dismissing search hands focus back to the field it opens from.
		if (rerenderShell && wasOpen) {
			this.listEl
				?.querySelectorAll<HTMLInputElement>('.tavern-search-input')[0]
				?.focus({ preventScroll: true });
		}
	}

	/** While search is open, the board behind it takes neither focus nor clicks. */
	private setBoardInert(inert: boolean): void {
		for (const panel of Array.from(this.contentEl.children) as HTMLElement[]) {
			if (panel !== this.searchOverlayEl) {
				panel.inert = inert;
			}
		}
	}

	private pushSearchOverlayScope(): void {
		if (this.overlayScope) {
			return;
		}

		const scope = new Scope(this.app.scope);
		scope.register(null, 'Escape', (event) => {
			event.preventDefault();
			event.stopImmediatePropagation();
			event.stopPropagation();
			this.closeSearchOverlay();
			return false;
		});
		this.app.keymap.pushScope(scope);
		this.overlayScope = scope;
	}

	private popSearchOverlayScope(): void {
		if (!this.overlayScope) {
			return;
		}

		this.app.keymap.popScope(this.overlayScope);
		this.overlayScope = null;
	}

	private prepareTaskSearch(): void {
		if (this.searchLibrary === this.library && this.searchClient) {
			return;
		}
		this.searchLibrary = this.library;
		this.searchRevision += 1;
		if (this.searchOverlayOpen) {
			this.searchAbort?.abort();
			this.setSearchPending(true);
		}
		this.searchTasks = new Map(
			projectTasks(this.library).map((task) => [taskSelectionKey(task), task]),
		);
		this.searchClient ??= this.deps.taskSearch ?? createTaskSearchClient();
		this.searchPreparation = this.searchClient.prepare(
			this.searchRevision,
			[...this.searchTasks].map(([id, task]) => ({
				id,
				text: task.text,
				sectionName: task.sectionName,
				projectTitle: task.projectTitle,
				projectPath: task.projectPath,
				checked: task.checked,
			})),
		);
		// Preparation is shared by queries. A failed prewarm is surfaced when search opens.
		void (async () => {
			try {
				await this.searchPreparation;
			} catch {}
		})();
		this.searchRequestKey = '';
	}

	private renderSearchOverlay(): void {
		if (!this.searchOverlayOpen) {
			return;
		}
		if (this.searchOverlayEl) {
			if (this.searchInput && this.searchInput.value !== this.query) {
				this.searchInput.value = this.query;
			}
			void this.requestTaskSearch();
			return;
		}
		const events = this.addChild(new Component());
		this.searchEvents = events;
		const overlay = this.contentEl.createDiv('tavern-search-overlay');
		this.searchOverlayEl = overlay;
		const closeOnEscape = (event: KeyboardEvent) => {
			// Escape in an open task menu closes only that menu; focus stays on the result row.
			if (event.key === 'Escape' && !this.contextTarget.isOpen()) {
				event.preventDefault();
				event.stopImmediatePropagation();
				event.stopPropagation();
				this.closeSearchOverlay();
			}
		};
		events.registerDomEvent(overlay, 'keydown', closeOnEscape, { capture: true });
		events.registerDomEvent(overlay, 'click', () => this.closeSearchOverlay());
		const panel = overlay.createDiv({
			attr: { 'aria-modal': 'true', role: 'dialog' },
			cls: 'tavern-search-overlay-panel',
		});
		// Named through labelledby: an aria-label shows as a tooltip over the dialog's empty space.
		this.labels.label(panel, ['Search tasks']);
		events.registerDomEvent(panel, 'click', (event) => event.stopPropagation());
		const input = focusable(
			panel.createEl('input', {
				cls: 'tavern-search-input tavern-search-overlay-input',
				placeholder: 'Search tasks…',
				type: 'text',
				value: this.query,
			}),
			'search-input',
		);
		this.searchInput = input;
		this.labels.label(input, ['Search Tavern tasks']);
		events.registerDomEvent(input, 'keydown', closeOnEscape);
		events.registerDomEvent(input, 'input', () => {
			this.query = input.value;
			void this.requestTaskSearch();
		});
		this.searchResults = panel.createDiv('tavern-search-results');
		this.labels.label(this.searchResults, ['Task search results']);
		this.searchResults.setAttribute('role', 'list');
		this.setBoardInert(true);
		input.focus();
		void this.requestTaskSearch();
	}

	private setSearchPending(pending: boolean): void {
		this.searchPending = pending;
		if (!this.searchResults) {
			return;
		}
		this.searchResults.inert = pending;
		this.searchResults.setAttribute('aria-busy', String(pending));
		if (pending) {
			this.searchResults.addClass('is-pending');
		} else {
			this.searchResults.removeClass('is-pending');
		}
	}

	private async requestTaskSearch(): Promise<void> {
		if (!this.searchOverlayOpen || this.closed) {
			return;
		}
		this.prepareTaskSearch();
		const { query } = this;
		const key = JSON.stringify([this.searchSession, this.searchRevision, query]);
		if (key === this.searchRequestKey) {
			if (!this.searchPending && this.searchResult) {
				this.renderSearchResults(this.searchResult);
			}
			return;
		}
		this.searchRequestKey = key;
		this.searchAbort?.abort();
		const abort = new AbortController();
		this.searchAbort = abort;
		const session = this.searchSession;
		const revision = this.searchRevision;
		const generation = ++this.searchGeneration;
		const request = { session, generation, revision, query };
		if (!query.trim()) {
			this.searchResult = undefined;
			this.setSearchPending(false);
			this.clearSearchRows();
			this.searchResults?.createDiv({
				cls: 'tavern-search-empty',
				text: 'Start typing to search open tasks.',
			});
			return;
		}
		this.setSearchPending(true);
		try {
			await this.searchPreparation;
			if (!this.currentSearch(request)) {
				return;
			}
			const result = await this.searchClient!.search(
				{ session, generation, revision, query },
				abort.signal,
			);
			if (!this.currentSearch(request)) {
				return;
			}
			this.searchResult = result;
			this.setSearchPending(false);
			this.renderSearchResults(result);
		} catch (error) {
			if (abort.signal.aborted || !this.currentSearch(request)) {
				return;
			}
			this.searchResult = undefined;
			this.setSearchPending(false);
			this.clearSearchRows();
			let message = String(error);
			if (error instanceof Error) {
				({ message } = error);
			}
			this.searchResults?.createDiv({
				cls: 'tavern-search-empty',
				text: `Task search failed: ${message}`,
			});
			const retry = this.searchResults?.createEl('button', { text: 'Retry search' });
			if (retry && this.searchRowEvents) {
				this.searchRowEvents.registerDomEvent(retry, 'click', () => void this.retryTaskSearch());
			}
		}
	}

	private currentSearch(request: SearchRequest): boolean {
		return (
			!this.closed &&
			this.searchOverlayOpen &&
			this.searchSession === request.session &&
			this.searchGeneration === request.generation &&
			this.searchRevision === request.revision &&
			this.query === request.query
		);
	}

	private async retryTaskSearch(): Promise<void> {
		const session = this.searchSession;
		this.setSearchPending(true);
		try {
			await this.searchClient?.retry();
		} catch {
			// The request path presents initialization failures with the same retry action.
		}
		if (!this.closed && this.searchOverlayOpen && this.searchSession === session) {
			this.searchLibrary = undefined;
			this.prepareTaskSearch();
			void this.requestTaskSearch();
		}
	}

	private clearSearchRows(): void {
		if (this.searchRowEvents) {
			this.removeChild(this.searchRowEvents);
		}
		this.searchRowEvents = this.addChild(new Component());
		this.searchResults?.empty();
		this.searchPresentationKey = '';
	}

	private renderSearchResults(result: SearchResult): void {
		if (!this.searchResults || this.activeEditors.size > 0) {
			return;
		}
		const tasks = result.ids.flatMap((id) => {
			const task = this.searchTasks.get(id);
			if (task) {
				return [task];
			}
			return [];
		});
		const key = JSON.stringify([
			result.revision,
			result.total,
			result.ids,
			tasks.map((task) => this.isTaskSelected(task)),
		]);
		if (key === this.searchPresentationKey) {
			return;
		}
		const results = this.searchResults;
		const focus = captureFocus(results, this.rowFocusIdentity);
		this.clearSearchRows();
		// Hovering a result would show an aria-label as a tooltip, so the count names the list instead.
		this.labels.label(this.searchResults, [
			`${countLabel(result.total, 'matching open task')}. Showing ${tasks.length}.`,
		]);
		this.searchPresentationKey = key;
		const previous = this.renderEvents;
		this.renderEvents = this.searchRowEvents!;
		try {
			if (!tasks.length) {
				this.searchResults.createDiv({
					cls: 'tavern-search-empty',
					text: 'No matching open tasks.',
				});
			}
			for (const task of tasks) {
				this.renderTaskSearchResult(results, task);
			}
		} finally {
			this.renderEvents = previous;
		}
		restoreFocus(results, focus, this.rowFocusIdentity);
		this.contextTarget.reapply();
	}

	private renderTaskSearchResult(containerEl: HTMLElement, task: ProjectBoardTask): void {
		const row = containerEl.createDiv('tavern-project-task tavern-search-task');
		row.setAttribute('role', 'listitem');
		row.setAttribute('data-tavern-row', taskRowId('search', task));
		row.setAttribute(FOCUS_HOME, 'search-input');
		this.rowTasks.set(row, { list: 'search', task });
		// Results are ranked, not a tree: every row sits flat and names its parent instead.
		this.applyTaskNesting(row, 0);
		const handle = this.renderTaskDragHandle(row, (event) => {
			event.dataTransfer?.setData(TASK_ID_MIME, task.id);
			event.dataTransfer?.setData(TASK_QUEUE_KEY_MIME, taskSelectionKey(task));
			this.setDailySource(event, task);
		});
		if (this.isTaskSelected(task)) {
			row.addClass('is-in-global-queue');
		}
		this.renderEvents.registerDomEvent(row, 'click', (event) => {
			this.openTaskProject(task, fromPointer(event));
		});
		this.renderEvents.registerDomEvent(row, 'contextmenu', (event) => {
			void this.showTaskContextMenu(event, task, 'search');
		});

		const checkbox = focusable(row.createEl('input', { type: 'checkbox' }), 'check');
		checkbox.checked = task.checked;
		this.renderEvents.registerDomEvent(checkbox, 'click', (event) => {
			event.stopPropagation();
		});
		this.renderEvents.registerDomEvent(checkbox, 'change', () => {
			if (checkbox.checked) {
				void this.completeFromRow(row, task);
			}
		});

		const content = row.createSpan('tavern-global-task-content');
		// Enter opens the result's project like a click on the row; Space or a click on the text edits it.
		const text = this.renderEditableTaskText(content, task.text, {
			activate: () => this.openTaskProject(task, false, true),
			task,
			depth: 0,
		});
		text.setAttribute('aria-description', 'Enter opens its project. Space edits it.');
		this.labels.label(checkbox, ['Complete', text]);
		this.labels.label(handle, ['Drag', text]);
		content.createSpan({
			cls: 'tavern-global-task-project',
			text: taskBreadcrumb(`${task.projectTitle} / ${task.sectionName}`, this.parentText(task)),
		});

		this.bindRowShortcuts(row, {
			move: Option.none(),
			toggleQueue: this.renderTaskPin(row, { list: 'search', task, text }),
		});
	}

	/** Opens a task's project; from the keyboard, focus moves to the task's text there when it shows. */
	private openTaskProject(task: ProjectBoardTask, pointer: boolean, focusTask = false): void {
		const animateDetail =
			pointer && (this.boardPage !== 'project' || this.selectedPath !== task.projectPath);
		this.boardPage = 'project';
		this.selectedPath = task.projectPath;
		this.sidebarOpen = false;
		this.closeSearchOverlay(false);
		this.renderShell(animateDetail);
		if (!focusTask) {
			return;
		}
		Option.match(
			Option.fromNullable(this.taskRow('project', task)).pipe(
				Option.flatMap((row) =>
					Option.fromNullable(row.querySelectorAll<HTMLElement>('.tavern-editable-task-text')[0]),
				),
			),
			{
				onNone: () => this.focusFilterHiding(task),
				onSome: (text) => {
					text.focus();
					Option.map(
						Option.flatMap(Option.fromNullable(this.detailEl), (detail) =>
							Option.map(detailScroller(detail), (scroller) => ({ detail, scroller })),
						),
						({ detail, scroller }) => revealFocus(detail, scroller),
					);
				},
			},
		);
	}

	/**
	 * Keyboard focus for a searched task the project filter hides: the filter, which says why the
	 * task is missing until it is edited, so focus never falls out of the view.
	 */
	private focusFilterHiding(task: ProjectBoardTask): void {
		Option.map(
			Option.fromNullable(this.detailFilterInput).pipe(
				Option.filter((input) => input.isConnected && this.projectQuery.trim().length > 0),
			),
			(input) => {
				const message = `“${task.text}” is hidden by the filter. Clear it to show the task.`;
				input.setAttribute('aria-description', message);
				input.addEventListener('input', () => input.removeAttribute('aria-description'), {
					once: true,
				});
				input.focus();
				new Notice(message);
			},
		);
	}

	/**
	 * Makes a sidebar card a keyboard-reachable button that marks the current page and opens on
	 * click, Enter or Space. `open` learns whether a pointer opened it.
	 */
	private activateCard(
		card: HTMLElement,
		{ key, selected }: { key: string; selected: boolean },
		open: (pointer: boolean) => void,
	): void {
		focusable(card, key);
		card.setAttribute('role', 'button');
		card.setAttribute('tabindex', '0');
		if (selected) {
			card.addClass('is-selected');
			card.setAttribute('aria-current', 'page');
		}
		this.renderEvents.registerDomEvent(card, 'click', (event) => open(fromPointer(event)));
		this.renderEvents.registerDomEvent(card, 'keydown', (event) => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				open(false);
			}
		});
	}

	private renderGlobalQueueCard(containerEl: HTMLElement, visibleProjects: ProjectSummary[]): void {
		const card = containerEl.createDiv('tavern-skill-card tavern-global-card');

		const openTaskCount = projectTasks({ projects: visibleProjects }).filter(
			(task) => !task.checked,
		).length;
		const header = card.createDiv('tavern-skill-header');
		setIcon(header.createSpan('tavern-global-icon'), 'list-tree');
		header.createSpan({ cls: 'tavern-skill-name', text: 'Global queue' });
		const meta = card.createDiv('tavern-skill-meta');
		queueCardCounts(this.boardModel().focusTasks.length, openTaskCount).forEach((count, index) => {
			if (index > 0) {
				meta.createSpan({
					cls: 'tavern-meta-separator',
					text: '·',
					attr: { 'aria-hidden': 'true' },
				});
			}
			this.renderCardCount(meta, count);
		});

		this.activateCard(
			card,
			{ key: 'card:global', selected: this.boardPage === 'global' },
			(pointer) => {
				const animateDetail = pointer && this.boardPage !== 'global';
				this.boardPage = 'global';
				this.sidebarOpen = false;
				this.renderShell(animateDetail);
			},
		);
	}

	private renderInboxCard(containerEl: HTMLElement): void {
		const card = containerEl.createDiv('tavern-skill-card tavern-global-card tavern-inbox-card');
		const header = card.createDiv('tavern-skill-header');
		setIcon(header.createSpan('tavern-global-icon'), 'inbox');
		header.createSpan({ cls: 'tavern-skill-name', text: 'Inbox' });
		const count = this.renderCardCount(
			card.createDiv('tavern-skill-meta'),
			inboxCardCount(noteOpenTaskCount(this.library.inbox)),
		);
		if (!count.hasClass('is-zero')) {
			count.addClass('has-work');
		}
		this.activateCard(
			card,
			{ key: 'card:inbox', selected: this.boardPage === 'inbox' },
			(pointer) => {
				const opening = this.boardPage !== 'inbox';
				if (opening) {
					this.projectQuery = '';
				}
				const animateDetail = pointer && opening;
				this.boardPage = 'inbox';
				this.sidebarOpen = false;
				this.renderShell(animateDetail);
			},
		);
	}

	/** Shows `text` as a tooltip over `target` only while `textEl` is cut off by an ellipsis. */
	private tooltipWhenClipped(target: HTMLElement, textEl: HTMLElement, text: string): void {
		this.renderEvents.registerDomEvent(target, 'pointerover', () => {
			if (isClipped(textEl)) {
				setTooltip(target, text, { delay: CLIPPED_TOOLTIP_DELAY });
			} else {
				target.removeAttribute('aria-label');
			}
		});
	}

	private renderCardCount(meta: HTMLElement, { text, zero }: CardCount): HTMLElement {
		const count = meta.createSpan({ cls: 'tavern-meta-item', text });
		if (zero) {
			count.addClass('is-zero');
		}
		return count;
	}

	private renderProjectCard(containerEl: HTMLElement, project: ProjectSummary): void {
		const card = containerEl.createDiv('tavern-skill-card tavern-project-card');

		const header = card.createDiv('tavern-skill-header');
		const name = header.createSpan({ cls: 'tavern-skill-name', text: project.title });
		const labelParts: LabelPart[] = [name];
		if (project.focused) {
			setIcon(header.createSpan('tavern-focused-star'), 'star');
			labelParts.push('focused');
		}
		const openTaskCount = noteOpenTaskCount(project);
		// The count column shows the bare number; the card's name keeps its meaning.
		const count = card.createSpan({ cls: 'tavern-project-count', text: String(openTaskCount) });
		if (openTaskCount === 0) {
			count.addClass('is-zero');
		}
		this.labels.label(card, [...labelParts, countLabel(openTaskCount, 'open task')]);
		this.tooltipWhenClipped(card, name, project.title);
		this.makeProjectCardDraggable(card, project);
		this.registerInboxTaskDropTarget(card, project);

		const selected = this.boardPage === 'project' && project.path === this.selectedPath;
		this.activateCard(card, { key: `card:${project.path}`, selected }, (pointer) => {
			const animateDetail =
				pointer && (this.boardPage !== 'project' || this.selectedPath !== project.path);
			if (this.selectedPath !== project.path || this.boardPage === 'inbox') {
				this.projectQuery = '';
			}
			this.boardPage = 'project';
			this.selectedPath = project.path;
			this.sidebarOpen = false;
			this.renderShell(animateDetail);
		});
	}

	private renderDetail(containerEl: HTMLElement): void {
		if (this.hasInlineEditors()) {
			return;
		}
		let project: ProjectSummary | undefined = undefined;
		if (this.boardPage === 'project') {
			project = this.boardModel().selectedProject;
		} else if (this.boardPage === 'inbox') {
			project = this.library.inbox;
		}
		const captureKeys = new Set(
			project?.note.sections.map((section) => JSON.stringify([project!.path, section.name])),
		);
		if (
			[...this.projectCaptures].some(
				([key, capture]) => this.activeEditors.has(capture.editor) && !captureKeys.has(key),
			)
		) {
			return;
		}
		const focused = [...this.projectCaptures.values()].find(
			({ input }) => input.ownerDocument.activeElement === input,
		)?.input;
		const focusedFilter = this.detailFilterInput;
		const filterFocused = focusedFilter?.ownerDocument.activeElement === focusedFilter;
		const savedScroll = Option.map(detailScroller(containerEl), (scroller) => ({
			key: this.renderedDetailKey,
			top: scroller.scrollTop,
		}));
		const pageKey = detailPageKey(this.boardPage, project?.path);
		const focus = captureFocus(containerEl, this.rowFocusIdentity);
		// The row an open task menu acts on stays under the menu through a background rebuild.
		const menuRowTop = Option.fromNullable(
			containerEl.querySelectorAll<HTMLElement>(`.${CONTEXT_TARGET}`)[0],
		).pipe(
			Option.filter(() => this.contextTarget.isOpen() && pageKey === this.renderedDetailKey),
			Option.map((row) => row.getBoundingClientRect().top),
		);
		try {
			containerEl.empty();
			containerEl.addClass('tavern-detail');

			if (this.errorMessage) {
				containerEl.createDiv({ cls: 'tavern-detail-empty', text: this.errorMessage });
				return;
			}

			if (this.boardPage === 'global') {
				this.renderGlobalWorkQueue(containerEl);
				return;
			}

			if (this.boardPage === 'inbox') {
				this.renderInbox(containerEl, project);
				return;
			}

			if (!project) {
				containerEl.createDiv({ cls: 'tavern-detail-empty', text: 'Select a project note.' });
				return;
			}

			const toolbar = containerEl.createDiv('tavern-detail-toolbar');
			this.renderDetailToolbar(toolbar, project);
			this.renderProjectLists(containerEl, toolbar, project);
		} finally {
			// Rebuilding replaces the scroller; restore its position before paint unless the page changed.
			this.renderedDetailKey = pageKey;
			Option.map(detailScroller(containerEl), (scroller) => {
				scroller.scrollTop = restoredScrollTop(savedScroll, pageKey);
				// A row whose own control triggered this rebuild returns to where the pointer left it.
				Option.map(this.rowAnchor, (anchor) =>
					Option.map(Option.fromNullable(this.taskRow(anchor.list, anchor.task)), (row) => {
						scroller.scrollTop = anchoredScrollTop(
							scroller.scrollTop,
							anchor.top,
							row.getBoundingClientRect().top,
						);
						this.glideSwap(anchor.list, taskRowId(anchor.list, anchor.task), anchor.tops);
					}),
				);
				this.continueSwapGlide();
			});
			// The pane is a region named by its page title.
			containerEl.setAttribute('role', 'region');
			Option.map(
				Option.fromNullable(containerEl.querySelectorAll<HTMLElement>('.tavern-detail-title')[0]),
				(title) => this.labels.label(containerEl, [title]),
			);
			// Keyboard focus survives the rebuild, falling back to a neighbouring row, which is
			// scrolled out from under a stuck header if it landed there.
			restoreFocus(containerEl, focus, this.rowFocusIdentity);
			Option.map(detailScroller(containerEl), (scroller) => revealFocus(containerEl, scroller));
			// An open task menu keeps its row marked, and in place, through the rebuild.
			this.contextTarget.reapply();
			Option.map(
				Option.all([
					menuRowTop,
					detailScroller(containerEl),
					Option.fromNullable(containerEl.querySelectorAll<HTMLElement>(`.${CONTEXT_TARGET}`)[0]),
				]),
				([top, scroller, row]) => {
					scroller.scrollTop = anchoredScrollTop(
						scroller.scrollTop,
						top,
						row.getBoundingClientRect().top,
					);
				},
			);
			for (const [key, capture] of this.projectCaptures) {
				if (!containerEl.contains(capture.form)) {
					this.projectCaptures.delete(key);
					this.captureEditors.delete(capture.editor);
					capture.editor.dispose();
				}
			}
			if (focused && containerEl.contains(focused)) {
				focused.focus({ preventScroll: true });
			} else if (
				filterFocused &&
				focusedFilter &&
				this.detailFilterInput &&
				containerEl.contains(this.detailFilterInput)
			) {
				this.detailFilterInput.focus({ preventScroll: true });
				this.detailFilterInput.setSelectionRange(
					focusedFilter.selectionStart,
					focusedFilter.selectionEnd,
					focusedFilter.selectionDirection ?? undefined,
				);
			}
		}
	}

	private renderInbox(containerEl: HTMLElement, inbox: ProjectSummary | undefined): void {
		const toolbar = containerEl.createDiv('tavern-detail-toolbar');
		const topRow = toolbar.createDiv('tavern-toolbar-top');
		const left = topRow.createDiv('tavern-toolbar-left');
		this.renderSidebarToggle(left);
		left.createEl('h2', { cls: 'tavern-detail-title', text: 'Inbox' });
		const right = topRow.createDiv('tavern-toolbar-right');
		this.renderRefreshButton(right);
		if (!inbox) {
			containerEl.createDiv({
				cls: 'tavern-detail-empty',
				text: inboxUnavailableMessage(this.deps.settings.projectFolders, this.inboxError),
			});
			return;
		}
		const meta = toolbar.createDiv('tavern-detail-meta-bar');
		meta.createSpan({ cls: 'tavern-meta-item', text: `${noteOpenTaskCount(inbox)} open` });
		meta.createSpan({ cls: 'tavern-meta-item', text: inbox.path });
		this.renderProjectLists(containerEl, toolbar, inbox);
	}

	private renderRefreshButton(containerEl: HTMLElement): void {
		const refreshButton = focusable(
			containerEl.createEl('button', {
				cls: 'tavern-toolbar-btn',
				attr: { 'aria-label': 'Refresh projects' },
			}),
			'refresh',
		);
		setIcon(refreshButton, 'refresh-cw');
		this.renderEvents.registerDomEvent(refreshButton, 'click', () => {
			void this.refreshProjects();
		});
	}

	private selectedProject(): ProjectSummary | undefined {
		return this.boardModel().selectedProject;
	}

	private renderGlobalWorkQueue(containerEl: HTMLElement): void {
		const openTasks = this.globalOpenTasks();

		const toolbar = containerEl.createDiv('tavern-detail-toolbar');
		this.renderGlobalToolbar(
			toolbar,
			this.library.projects.length,
			this.boardModel().openTaskCount,
		);

		this.renderGlobalTaskFilter(toolbar, () => {
			const filteredOpenTasks = this.globalOpenTasks();
			taskBody.empty();
			this.renderGlobalTaskBody(taskBody, filteredOpenTasks);
		});
		const body = containerEl.createDiv('tavern-detail-body');
		const taskBody = body.createDiv('tavern-global-task-body');
		this.renderGlobalTaskBody(taskBody, openTasks);
	}

	private globalOpenTasks(): ProjectBoardTask[] {
		const tasks = projectTasks(this.library);
		return filterTasks(
			tasks.filter((task) => !task.checked),
			this.globalTaskQuery,
		);
	}

	private renderGlobalTaskFilter(containerEl: HTMLElement, onInput: () => void): void {
		const filterEl = containerEl.createDiv('tavern-project-filter tavern-global-task-filter');
		setIcon(filterEl.createSpan('tavern-search-icon'), 'search');
		const input = filterEl.createEl('input', {
			cls: 'tavern-search-input tavern-project-filter-input',
			placeholder: 'Filter global tasks…',
			type: 'text',
			value: this.globalTaskQuery,
		});
		this.labels.label(input, ['Filter global tasks']);
		this.detailFilterInput = input;
		this.renderEvents.registerDomEvent(input, 'input', () => {
			this.globalTaskQuery = input.value;
			onInput();
		});
	}

	private renderGlobalTaskBody(containerEl: HTMLElement, openTasks: ProjectBoardTask[]): void {
		this.renderFocusQueue(containerEl);
		const section = containerEl.createDiv('tavern-project-section tavern-global-task-section');
		if (this.availableTasksCollapsed) {
			section.addClass('is-collapsed');
		}
		const header = section.createDiv('tavern-project-section-header');
		const titleWrap = header.createDiv('tavern-project-section-heading');
		const collapseButton = focusable(
			titleWrap.createEl('button', {
				cls: 'tavern-project-section-toggle',
				attr: { 'aria-expanded': String(!this.availableTasksCollapsed) },
			}),
			'available-toggle',
		);
		this.drawChevron(collapseButton, 'available-toggle', !this.availableTasksCollapsed);
		this.renderEvents.registerDomEvent(collapseButton, 'click', (event) => {
			this.turnChevronOnRender('available-toggle', event);
			this.availableTasksCollapsed = !this.availableTasksCollapsed;
			this.deps.settings.availableTasksCollapsed = this.availableTasksCollapsed;
			void this.deps.saveSettings();
			this.renderShell();
		});
		const availableTitle = titleWrap.createDiv({
			cls: 'tavern-project-section-title',
			text: 'Available tasks',
		});
		// Named by its visible title, so hovering it shows no tooltip; aria-expanded gives the state.
		this.labels.label(collapseButton, [availableTitle]);
		header.createSpan({ cls: 'tavern-project-section-count', text: `${openTasks.length} shown` });

		if (this.availableTasksCollapsed) {
			return;
		}

		if (openTasks.length === 0) {
			Option.match(activeFilter(this.globalTaskQuery), {
				onNone: () => section.createDiv({ cls: 'tavern-list-empty', text: 'No open tasks found.' }),
				onSome: () =>
					this.renderFilterNoMatch(section, this.globalTaskQuery, () => {
						this.globalTaskQuery = '';
					}),
			});
			return;
		}

		for (const task of openTasks) {
			this.renderGlobalTask(section, task);
		}
	}

	private renderGlobalToolbar(
		toolbar: HTMLElement,
		projectCount: number,
		openTaskCount: number,
	): void {
		const topRow = toolbar.createDiv('tavern-toolbar-top');
		const left = topRow.createDiv('tavern-toolbar-left');
		this.renderSidebarToggle(left);
		left.createEl('h2', { cls: 'tavern-detail-title', text: 'Global queue' });

		const right = topRow.createDiv('tavern-toolbar-right');
		this.renderRefreshButton(right);

		const meta = toolbar.createDiv('tavern-detail-meta-bar');
		meta.createSpan({ cls: 'tavern-meta-item', text: countLabel(projectCount, 'project') });
		meta.createSpan({ cls: 'tavern-meta-item', text: countLabel(openTaskCount, 'open task') });
		meta.createSpan({
			cls: 'tavern-meta-item',
			text: this.deps.settings.projectFolders.join(', '),
		});
	}

	private renderDetailToolbar(toolbar: HTMLElement, project: ProjectSummary): void {
		const topRow = toolbar.createDiv('tavern-toolbar-top');
		const left = topRow.createDiv('tavern-toolbar-left');
		this.renderSidebarToggle(left);
		left.createEl('h2', { cls: 'tavern-detail-title', text: project.title });

		const right = topRow.createDiv('tavern-toolbar-right');
		let focusLabel = 'Add to focused projects';
		if (project.focused) {
			focusLabel = 'Remove from focused projects';
		}
		const focusButton = focusable(
			right.createEl('button', {
				cls: 'tavern-toolbar-btn tavern-focus-btn',
				attr: {
					'aria-label': focusLabel,
					'aria-pressed': String(project.focused),
				},
			}),
			'star',
		);
		if (project.focused) {
			focusButton.addClass('is-focused');
		}
		setIcon(focusButton, 'star');
		this.renderEvents.registerDomEvent(focusButton, 'click', async () => {
			await Effect.runPromiseExit(
				setVaultProjectFocused(this.deps.vault, project.path, !project.focused),
			);
			await this.refreshProjects();
		});
		this.renderRefreshButton(right);
		// Every detail page shares one header: title, chips, a rule, then the filter.
		const meta = toolbar.createDiv('tavern-detail-meta-bar');
		meta.createSpan({ cls: 'tavern-meta-item', text: `${noteOpenTaskCount(project)} open` });
		meta.createSpan({ cls: 'tavern-meta-item', text: project.folderName });
		meta.createSpan({ cls: 'tavern-meta-item', text: project.path });
	}

	private renderSidebarToggle(containerEl: HTMLElement): void {
		const toggle = focusable(
			containerEl.createEl('button', {
				cls: 'tavern-sidebar-toggle',
				attr: {
					'aria-label': 'Toggle project navigation',
					'aria-expanded': String(this.sidebarOpen),
				},
			}),
			'sidebar-toggle',
		);
		setIcon(toggle, 'panel-left');
		this.renderEvents.registerDomEvent(toggle, 'click', () => {
			this.sidebarOpen = !this.sidebarOpen;
			this.renderShell();
		});
	}

	private renderProjectLists(
		containerEl: HTMLElement,
		toolbar: HTMLElement,
		project: ProjectSummary,
	): void {
		// The filter closes the header, at the same height on every page.
		this.renderProjectFilter(
			toolbar,
			() => {
				list.empty();
				this.renderProjectSections(list, project);
			},
			taskFilterCopy(project.note),
		);
		const body = containerEl.createDiv('tavern-detail-body');
		const list = body.createDiv('tavern-project-lists');
		this.renderProjectSections(list, project);
	}

	private renderProjectSections(containerEl: HTMLElement, project: ProjectSummary): void {
		const matches = project.note.sections.reduce(
			(count, section) => count + filterTasks(section.tasks, this.projectQuery).length,
			0,
		);
		// A filter that hides every task says so, instead of leaving empty sections.
		if (matches === 0 && Option.isSome(activeFilter(this.projectQuery))) {
			this.renderFilterNoMatch(containerEl, this.projectQuery, () => {
				this.projectQuery = '';
			});
			return;
		}
		for (const section of project.note.sections) {
			const filteredTasks = filterTasks(section.tasks, this.projectQuery);
			const visibleTasks = new Set(filteredTasks);
			const sectionEl = containerEl.createDiv('tavern-project-section');
			const sectionHeader = sectionEl.createDiv('tavern-project-section-header');
			const title = sectionHeader.createDiv({ cls: 'tavern-project-section-title' });
			if (section.name.includes('[[')) {
				this.renderInlineTaskMarkdown(title, section.name, project.path);
			} else {
				title.setText(section.name);
			}
			// An empty section shows no count; the header still names it.
			if (filteredTasks.length > 0) {
				sectionHeader.createSpan({
					cls: 'tavern-project-section-count',
					text: `${filteredTasks.length}`,
				});
			}
			this.renderEvents.registerDomEvent(sectionEl, 'dragover', (event) => {
				this.markDropTarget(event, sectionEl);
			});
			this.renderEvents.registerDomEvent(sectionEl, 'dragleave', () => {
				this.clearDropTarget(sectionEl);
			});
			this.renderEvents.registerDomEvent(sectionEl, 'drop', (event) => {
				event.preventDefault();
				this.clearDropTarget(sectionEl);
				const task = this.projectTaskFromDrop(project.path, event);
				if (task) {
					void this.moveTask(task, section.name);
				}
			});

			let renderedTaskCount = 0;
			for (const line of section.lines) {
				if (line.type === 'text') {
					this.renderMarkdownLine(sectionEl, line.raw, project.path);
				} else if (visibleTasks.has(line.task)) {
					this.renderTask(sectionEl, project, line.task);
					renderedTaskCount += 1;
				}
			}

			if (renderedTaskCount === 0) {
				sectionEl.addClass('is-empty');
			}
			// The field names its section for assistive technology; the inbox's lone section is the inbox.
			let addLabel: LabelPart[] = ['Add a task to', title];
			let addTarget = section.name;
			if (isInboxNote(project.note) && project.note.sections.length === 1) {
				addLabel = ['Add a task to the inbox'];
				addTarget = 'the inbox';
			}
			this.renderAddTaskInput(sectionEl, project, {
				label: addLabel,
				sectionName: section.name,
				target: addTarget,
			});
		}
	}

	/** "No tasks match …" with a Clear filter button that empties the filter and focuses it. */
	private renderFilterNoMatch(containerEl: HTMLElement, query: string, clear: () => void): void {
		const empty = containerEl.createDiv('tavern-filter-empty');
		empty.createEl('p', { cls: 'tavern-filter-empty-text', text: filterNoMatchLabel(query) });
		const button = focusable(
			empty.createEl('button', { cls: 'tavern-filter-clear', text: 'Clear filter' }),
			'clear-filter',
		);
		this.renderEvents.registerDomEvent(button, 'click', () => {
			clear();
			this.renderShell();
			this.detailFilterInput?.focus();
		});
	}

	private renderAddTaskInput(
		containerEl: HTMLElement,
		project: ProjectSummary,
		{
			label,
			sectionName,
			target,
		}: {
			readonly label: readonly LabelPart[];
			readonly sectionName: string;
			readonly target: string;
		},
	): void {
		const key = JSON.stringify([project.path, sectionName]);
		const capture = this.projectCaptures.get(key);
		if (capture) {
			containerEl.appendChild(capture.form);
			// The rebuilt section has a new title element to take the name from.
			this.labels.label(capture.input, label);
			return;
		}
		const form = containerEl.createDiv('tavern-add-task');
		const input = focusable(
			form.createEl('input', {
				cls: 'tavern-add-task-input',
				placeholder: 'Add a task…',
				type: 'text',
			}),
			`add:${sectionName}`,
		);
		// Named without a tooltip: the placeholder already says what the field does.
		this.labels.label(input, label);
		const button = form.createEl('button', {
			attr: { 'aria-label': `Create task in ${target}` },
			cls: 'tavern-add-task-button',
			type: 'button',
		});
		setIcon(button, 'plus');

		const editor = this.bindTaskCapture(form, input, async (plan) => {
			try {
				if (this.deps.dailyLogs?.addProjectTaskPlan) {
					const mapping = await this.deps.dailyLogs.addProjectTaskPlan(
						project.path,
						sectionName,
						plan,
					);
					this.remapTaskReferences(project.path, mapping);
				} else {
					const mapping = await Effect.runPromise(
						addVaultProjectTaskPlan({
							vault: this.deps.vault,
							projectPath: project.path,
							sectionName,
							plan,
						}),
					);
					await this.remapEditedTaskKeys(project.path, mapping);
				}
			} catch (error) {
				if (!this.closed) {
					this.notifyFailure(
						'add the task',
						Option.some(errorMessage(error)),
						`${TASK_WRITE_NEXT_STEP} Your text is kept.`,
					);
				}
				throw error;
			}
		});
		this.projectCaptures.set(key, { form, input, editor });
		this.renderEvents.registerDomEvent(button, 'mousedown', (event) => event.preventDefault());
		this.renderEvents.registerDomEvent(button, 'click', async (event) => {
			event.preventDefault();
			event.stopPropagation();
			try {
				await editor.commit();
			} catch {
				/* The draft remains editable and its save callback reports the failure. */
			}
		});
	}

	private renderProjectFilter(
		containerEl: HTMLElement,
		onInput: () => void,
		{ label, placeholder }: { label: string; placeholder: string },
	): void {
		const filterEl = containerEl.createDiv('tavern-project-filter');
		setIcon(filterEl.createSpan('tavern-search-icon'), 'search');
		const input = filterEl.createEl('input', {
			cls: 'tavern-search-input tavern-project-filter-input',
			placeholder,
			type: 'text',
			value: this.projectQuery,
		});
		this.labels.label(input, [label]);
		this.detailFilterInput = input;
		this.renderEvents.registerDomEvent(input, 'input', () => {
			this.projectQuery = input.value;
			onInput();
		});
	}

	private renderMarkdownLine(containerEl: HTMLElement, raw: string, sourcePath: string): void {
		const trimmed = raw.trim();
		if (trimmed.length === 0 || trimmed.startsWith('# ')) {
			return;
		}

		const text = this.formatMarkdownText(trimmed);
		const line = containerEl.createDiv({ cls: 'tavern-markdown-line' });
		if (text.includes('[[')) {
			this.renderInlineTaskMarkdown(line, text, sourcePath);
		} else {
			line.setText(text);
		}
	}

	private formatMarkdownText(markdown: string): string {
		return markdown
			.replace(/^⇱\s*/, '')
			.replace(/\s*▴$/, '')
			.trim();
	}

	private renderTask(containerEl: HTMLElement, project: ProjectSummary, task: ProjectTask): void {
		const taskEl = containerEl.createDiv('tavern-project-task');
		const boardTask = this.findBoardTask(project.path, task.id);
		taskEl.setAttribute('data-tavern-row', taskRowId('project', boardTask));
		taskEl.setAttribute(FOCUS_HOME, `add:${task.sectionName}`);
		if (boardTask) {
			this.rowTasks.set(taskEl, { list: 'project', task: boardTask });
		}
		this.applyTaskNesting(taskEl, taskNestingDepth(task.indent));
		if (this.isTaskSelected(boardTask)) {
			taskEl.addClass('is-in-global-queue');
		}
		if (task.checked) {
			taskEl.addClass('is-done');
		}
		const handle = this.renderTaskDragHandle(taskEl, (event) => {
			event.dataTransfer?.setData(TASK_ID_MIME, task.id);
			event.dataTransfer?.setData(taskDragKeyMime(project.note), taskSelectionKey(boardTask));
			if (boardTask) {
				this.rememberDailySource(event, boardTask);
			}
			if (isInboxNote(project.note)) {
				this.listEl?.addClass('is-receiving-task');
			}
		});
		this.renderEvents.registerDomEvent(handle, 'dragend', () => {
			this.listEl?.removeClass('is-receiving-task');
		});
		this.renderEvents.registerDomEvent(taskEl, 'dragover', (event) => {
			this.markTaskDropTarget(event, taskEl);
		});
		this.renderEvents.registerDomEvent(taskEl, 'dragleave', () => {
			this.clearTaskDropTarget(taskEl);
		});
		this.renderEvents.registerDomEvent(taskEl, 'drop', (event) => {
			event.preventDefault();
			event.stopPropagation();
			this.clearTaskDropTarget(taskEl);
			const sourceTask = this.projectTaskFromDrop(project.path, event);
			if (sourceTask) {
				void this.moveTaskToPosition(
					sourceTask,
					boardTask,
					taskDropPlacement(taskEl, event, renderedIndent(taskEl)),
				);
			}
		});
		this.renderEvents.registerDomEvent(taskEl, 'contextmenu', (event) => {
			void this.showTaskContextMenu(event, boardTask, 'project');
		});

		const canReopen = boardTask && this.deps.dailyLogs?.setProjectTaskChecked;
		let checkboxVerb = 'Complete';
		if (canReopen && task.checked) {
			checkboxVerb = 'Reopen';
		}
		const checkbox = focusable(taskEl.createEl('input', { type: 'checkbox' }), 'check');
		checkbox.checked = task.checked;
		checkbox.disabled = task.checked && task.sectionName === DONE_SECTION_NAME && !canReopen;
		this.renderEvents.registerDomEvent(checkbox, 'change', () => {
			if (checkbox.checked) {
				void this.completeFromRow(taskEl, boardTask);
			} else if (canReopen && boardTask) {
				void this.setProjectTaskChecked(boardTask, false);
			}
		});

		const text = this.renderEditableTaskText(taskEl, task.text, { task: boardTask });
		this.labels.label(checkbox, [checkboxVerb, text]);
		this.labels.label(handle, ['Drag', text]);

		// Inbox tasks are dispatched to projects and done tasks are finished; neither joins the queue.
		const toggleQueue = Option.some(project.note).pipe(
			Option.filter((note) => !isInboxNote(note) && !task.checked),
			Option.flatMap(() => this.renderTaskPin(taskEl, { list: 'project', task: boardTask, text })),
		);
		const reorder = taskEl.createSpan('tavern-project-task-reorder');
		this.renderReorderButton(reorder, boardTask, 'up');
		this.renderReorderButton(reorder, boardTask, 'down');
		this.bindRowShortcuts(taskEl, {
			move: Option.some((direction) =>
				this.keepRowInPlace({ list: 'project', row: taskEl, swap: true, task: boardTask }, () =>
					this.reorderTask(boardTask, direction),
				),
			),
			toggleQueue,
		});
	}

	private renderGlobalTask(containerEl: HTMLElement, task: ProjectBoardTask): void {
		const row = containerEl.createDiv('tavern-project-task tavern-global-task');
		row.setAttribute('data-tavern-row', taskRowId('available', task));
		row.setAttribute(FOCUS_HOME, 'available-toggle');
		this.rowTasks.set(row, { list: 'available', task });
		this.applyTaskNesting(row, taskNestingDepth(task.indent));
		if (this.isTaskSelected(task)) {
			row.addClass('is-in-global-queue');
		}
		if (task.checked) {
			row.addClass('is-done');
		}
		const handle = this.renderTaskDragHandle(row, (event) => {
			event.dataTransfer?.setData(TASK_QUEUE_KEY_MIME, taskSelectionKey(task));
			this.setDailySource(event, task);
		});
		this.renderEvents.registerDomEvent(row, 'contextmenu', (event) => {
			void this.showTaskContextMenu(event, task, 'available');
		});
		const checkbox = focusable(row.createEl('input', { type: 'checkbox' }), 'check');
		checkbox.checked = task.checked;
		this.renderEvents.registerDomEvent(checkbox, 'change', () => {
			if (checkbox.checked) {
				void this.completeFromRow(row, task);
			}
		});

		const content = row.createSpan('tavern-global-task-content');
		const text = this.renderEditableTaskText(content, task.text, { task });
		this.labels.label(checkbox, ['Complete', text]);
		this.labels.label(handle, ['Drag', text]);
		content.createSpan({ cls: 'tavern-global-task-project', text: task.projectTitle });

		this.bindRowShortcuts(row, {
			move: Option.none(),
			toggleQueue: this.renderTaskPin(row, { list: 'available', task, text }),
		});
	}

	private applyTaskNesting(containerEl: HTMLElement, depth: number): void {
		containerEl.style.setProperty('--tavern-task-depth', `${depth}`);
		if (depth > 0) {
			containerEl.addClass('is-nested');
		}
	}

	/** Source ancestry for every task, computed once per loaded library. */
	private taskAncestry(): Map<string, ProjectBoardTask[]> {
		if (this.ancestryCache?.library !== this.library) {
			this.ancestryCache = {
				ancestors: taskAncestors(projectTasks(this.library)),
				library: this.library,
			};
		}
		return this.ancestryCache.ancestors;
	}

	/** The plain text of a task's source parent, if it has one. */
	private parentText(task: ProjectBoardTask): Option.Option<string> {
		return Option.map(
			Option.fromNullable(this.taskAncestry().get(taskSelectionKey(task))?.at(-1)),
			(parent) => plainTaskText(parent.text),
		);
	}

	/** The row's drag handle; the caller names it after the row's text. */
	private renderTaskDragHandle(
		row: HTMLElement,
		onDragStart: (event: DragEvent) => void,
	): HTMLElement {
		const handle = focusable(
			row.createEl('button', { cls: 'tavern-task-drag-handle', attr: { tabindex: '-1' } }),
			'drag',
		);
		handle.draggable = true;
		setIcon(handle, 'grip-vertical');
		this.renderEvents.registerDomEvent(handle, 'click', (event) => event.stopPropagation());
		this.renderEvents.registerDomEvent(handle, 'dragstart', (event) => {
			startRowDrag(row, event);
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = 'copyMove';
			}
			onDragStart(event);
		});
		this.renderEvents.registerDomEvent(handle, 'dragend', () => {
			endRowDrag(row);
		});
		return handle;
	}

	private setDailySource(event: DragEvent, task: ProjectBoardTask): void {
		if (indentWidth(task.indent) === 0) {
			this.rememberDailySource(event, task);
		} else {
			this.dailyDragSource = undefined;
		}
	}

	private rememberDailySource(event: DragEvent, task: ProjectBoardTask): void {
		const key = taskSelectionKey(task);
		this.dailyDragSource = { key, task };
		event.dataTransfer?.setData(DAILY_SOURCE_MIME, key);
	}

	/**
	 * The row's queue toggle: named "Queue <task>", reporting its state through aria-pressed, and
	 * returning its action so the row's `q` shortcut does the same. A task queued as part of an
	 * ancestor's tree shows as queued but has no action: it leaves the queue only with that tree.
	 */
	private renderTaskPin(
		containerEl: HTMLElement,
		{
			list,
			task,
			text,
		}: { list: TaskRowList; task: ProjectBoardTask | undefined; text: HTMLElement },
	): Option.Option<() => Promise<void>> {
		const selected = this.isTaskSelected(task);
		const toggleButton = focusable(
			containerEl.createEl('button', {
				cls: 'tavern-project-task-pin tavern-queue-toggle',
				attr: { 'aria-pressed': String(selected) },
			}),
			'queue',
		);
		this.labels.label(toggleButton, ['Queue', text]);
		toggleButton.setAttribute('aria-keyshortcuts', 'Q');
		// A quiet icon offers queueing; a queued task shows a labelled pill that stays visible.
		if (selected) {
			toggleButton.addClass('is-selected');
			setIcon(toggleButton.createSpan('tavern-queue-toggle-icon'), 'list-checks');
			toggleButton.createSpan({ cls: 'tavern-queue-toggle-label', text: 'Queued' });
			setTooltip(toggleButton, 'Remove from focus queue (Q)');
		} else {
			setIcon(toggleButton.createSpan('tavern-queue-toggle-icon'), 'list-plus');
			setTooltip(toggleButton, 'Add to focus queue (Q)');
		}
		const included = Option.flatMap(Option.fromNullable(task), (queued) =>
			this.queuedAncestorOf(queued),
		);
		Option.map(included, (ancestor) => {
			toggleButton.addClass('is-included');
			toggleButton.setAttribute('aria-disabled', 'true');
			toggleButton.removeAttribute('aria-keyshortcuts');
			setTooltip(toggleButton, `In the focus queue with “${plainTaskText(ancestor.text)}”`);
		});
		const toggle = (): Promise<void> =>
			this.keepRowInPlace({ list, row: containerEl, task }, () => this.toggleTaskSelection(task));
		this.renderEvents.registerDomEvent(toggleButton, 'click', (event) => {
			event.stopPropagation();
			if (Option.isNone(included)) {
				void toggle();
			}
		});
		return Option.filter(Option.some(toggle), () => Option.isNone(included));
	}

	/** The queued ancestor whose tree puts this task in the focus queue, if there is one. */
	private queuedAncestorOf(task: ProjectBoardTask): Option.Option<ProjectBoardTask> {
		return queuedAncestor(
			this.taskAncestry().get(taskSelectionKey(task)) ?? [],
			this.deps.settings.boardTaskKeys,
		);
	}

	/**
	 * Keyboard shortcuts for the task row that has keyboard focus, announced on its text through
	 * aria-keyshortcuts: Q toggles its queue membership and Alt+ArrowUp/Down moves it. A row without
	 * the matching action lets the key through.
	 */
	private bindRowShortcuts(
		row: HTMLElement,
		actions: {
			move: Option.Option<(direction: 'down' | 'up') => Promise<void>>;
			toggleQueue: Option.Option<() => Promise<void>>;
		},
	): void {
		const moveBy = (direction: 'down' | 'up') =>
			Option.map(actions.move, (move) => () => move(direction));
		const action = (shortcut: RowShortcut): Option.Option<() => Promise<void>> =>
			Match.value(shortcut).pipe(
				Match.when('toggle-queue', () => actions.toggleQueue),
				Match.when('move-up', () => moveBy('up')),
				Match.when('move-down', () => moveBy('down')),
				Match.exhaustive,
			);
		const shortcuts = [
			...Option.toArray(Option.as(actions.toggleQueue, 'Q')),
			...Option.toArray(Option.as(actions.move, 'Alt+ArrowUp Alt+ArrowDown')),
		];
		Option.map(
			Option.filter(
				Option.fromNullable(row.querySelectorAll<HTMLElement>('.tavern-editable-task-text')[0]),
				() => shortcuts.length > 0,
			),
			(text) => text.setAttribute('aria-keyshortcuts', shortcuts.join(' ')),
		);
		this.renderEvents.registerDomEvent(row, 'keydown', (event) => {
			// An open task menu owns the keyboard; its row must not change underneath it.
			if (this.contextTarget.isOpen()) {
				return;
			}
			Option.map(Option.flatMap(rowShortcut(event, event.target as HTMLElement), action), (run) => {
				event.preventDefault();
				event.stopPropagation();
				void run();
			});
		});
	}

	/** Renders a task's editable text and returns it, so row controls can be named after it. */
	private renderEditableTaskText(
		containerEl: HTMLElement,
		text: string,
		options: TaskTextEditorOptions,
	): HTMLElement {
		const label = focusable(
			containerEl.createSpan('tavern-project-task-text tavern-editable-task-text'),
			'text',
		);
		this.labels.label(label, ['Edit', label]);
		// The visible text is the name; a tooltip only appears when the text is cut off.
		this.renderEvents.registerDomEvent(label, 'pointerover', () => {
			if (!label.hasClass('is-editing') && isClipped(label)) {
				setTooltip(label, plainTaskText(text), { delay: CLIPPED_TOOLTIP_DELAY });
			} else {
				label.removeAttribute('aria-label');
			}
		});
		// Focus-queue rows are task rows too; without them the editor has no row to edit in.
		const row = (containerEl.closest<HTMLElement>('.tavern-project-task') ??
			containerEl.closest<HTMLElement>('.tavern-focus-task'))!;
		if (options.task) {
			this.renderedTaskReferences.set(label, options.task);
			if (!this.taskReferencePruneScheduled) {
				this.taskReferencePruneScheduled = true;
				queueMicrotask(() => {
					this.taskReferencePruneScheduled = false;
					this.pruneTaskReferences();
				});
			}
		}
		const depth = options.depth ?? taskNestingDepth(options.task?.indent ?? '');
		const editor = createTaskTextEditor({
			containerEl: label,
			rowEl: row,
			text,
			depth,
			renderText: (container, value) =>
				this.renderInlineTaskMarkdown(
					container,
					value || 'Untitled task',
					options.sourcePath ?? options.task?.projectPath ?? '',
				),
			getSubtreeEnd: () => taskSubtreeEnd(row, depth),
			createDraftRow: (after, nextDepth) => this.createTaskDraftRow(after, nextDepth),
			onCommit: (plan) =>
				this.commitTaskEdit(plan, async () => {
					if (options.onSave) {
						await options.onSave(plan);
					} else {
						await this.editTask(options.task, plan);
					}
				}),
			onEditingChange: (editing) => this.taskEditingChanged(editor, editing),
			onActivate: options.activate,
		});
		this.renderEvents.registerDomEvent(label, 'focus', () => this.pushRestingTextScope(editor));
		this.renderEvents.registerDomEvent(label, 'blur', () => this.popRestingTextScope(editor));
		this.renderEvents.register(() => this.popRestingTextScope(editor));
		if (this.renderEvents === this.searchRowEvents) {
			this.searchEditors.add(editor);
			this.renderEvents.register(() => this.searchEditors.delete(editor));
		}
		this.renderEvents.register(() => editor.dispose());
		return label;
	}

	private createTaskDraftRow(
		after: HTMLElement,
		depth: number,
	): { rowEl: HTMLElement; containerEl: HTMLElement } {
		const row = after.parentElement!.createDiv('tavern-project-task tavern-task-draft');
		if (after.hasClass('tavern-daily-task') || after.closest('.tavern-daily-content')) {
			row.addClass('tavern-daily-task');
		}
		row.style.setProperty('--tavern-task-depth', String(depth));
		if (depth > 0) {
			row.addClass('is-nested');
		}
		row.createSpan('tavern-task-draft-checkbox');
		const container = row.createSpan('tavern-project-task-text tavern-editable-task-text');
		after.after(row);
		return { rowEl: row, containerEl: container };
	}

	private bindTaskCapture(
		row: HTMLElement,
		input: HTMLInputElement,
		onCommit: (plan: TaskEditPlan) => Promise<void>,
	): TaskTextEditor {
		const editor = createTaskTextEditor({
			containerEl: input.parentElement!,
			rowEl: row,
			text: '',
			inputEl: input,
			isNew: true,
			isCapture: true,
			renderText: () => {},
			createDraftRow: (after, depth) => this.createTaskDraftRow(after, depth),
			onCommit: (plan) => this.commitTaskEdit(plan, () => onCommit(plan)),
			onEditingChange: (editing) => this.taskEditingChanged(editor, editing),
		});
		this.captureEditors.add(editor);
		this.renderEvents.registerDomEvent(input, 'focus', () => editor.open());
		this.renderEvents.registerDomEvent(input, 'input', () => editor.open());
		this.renderEvents.register(() => editor.dispose());
		return editor;
	}

	private async commitTaskEdit(plan: TaskEditPlan, save: () => Promise<void>): Promise<void> {
		try {
			await save();
		} catch (error) {
			if (this.closed) {
				showTaskEditRecovery(this.app, plan);
			}
			throw error;
		}
	}

	private hasInlineEditors(): boolean {
		return [...this.activeEditors].some((editor) => !this.captureEditors.has(editor));
	}

	private taskEditingChanged(editor: TaskTextEditor, editing: boolean): void {
		if (editing) {
			this.activeEditors.add(editor);
			if (!this.editingScope) {
				const scope = new Scope(this.overlayScope ?? this.app.scope);
				const handle = (event: KeyboardEvent) => {
					for (const active of this.activeEditors) {
						if (active.handleKeydown(event)) {
							return false;
						}
					}
					return undefined;
				};
				scope.register(null, 'Enter', handle);
				scope.register(null, 'Escape', handle);
				this.app.keymap.pushScope(scope);
				this.editingScope = scope;
			}
		} else {
			this.activeEditors.delete(editor);
			if (this.activeEditors.size === 0) {
				this.popTaskEditingScope();
			}
			if (!this.closed && this.activeEditors.size === 0) {
				void this.refreshProjects();
			}
		}
	}

	/**
	 * While resting task text has focus, Enter with any modifier belongs to the text: Obsidian's own
	 * Mod+Enter and Alt+Enter hotkeys would otherwise take the key before the text sees it. The
	 * handler leaves the key unhandled, so the text's keydown still decides what Enter does.
	 */
	private pushRestingTextScope(editor: TaskTextEditor): void {
		this.dropRestingTextScope();
		const scope = new Scope(this.overlayScope ?? this.app.scope);
		scope.register(null, 'Enter', () => true);
		this.app.keymap.pushScope(scope);
		this.restingTextScope = { editor, scope };
	}

	/** Drops `editor`'s resting text scope; another editor's stays. */
	private popRestingTextScope(editor: TaskTextEditor): void {
		if (this.restingTextScope?.editor === editor) {
			this.dropRestingTextScope();
		}
	}

	private dropRestingTextScope(): void {
		Option.map(Option.fromNullable(this.restingTextScope), ({ scope }) => {
			this.app.keymap.popScope(scope);
			this.restingTextScope = null;
		});
	}

	private popTaskEditingScope(): void {
		if (this.editingScope) {
			this.app.keymap.popScope(this.editingScope);
			this.editingScope = null;
		}
	}

	private async finishTaskEditing(): Promise<void> {
		await Promise.all([...this.activeEditors].map((editor) => editor.commit()));
	}

	private renderInlineTaskMarkdown(
		containerEl: HTMLElement,
		text: string,
		sourcePath: string,
	): void {
		const segments = inlineMarkdownLinkSegments(text);
		if (segments.length === 0) {
			containerEl.createSpan({ text });
			return;
		}

		for (const segment of segments) {
			if (segment.type === 'text') {
				containerEl.createSpan({ text: unescapeInlineMarkdownText(segment.text) });
			} else if (segment.type === 'internal') {
				const link = containerEl.createEl('a', {
					attr: { href: segment.href, 'data-href': segment.href },
					cls: 'internal-link tavern-internal-link',
					text: segment.text,
				});
				this.updateInternalLinkState(link, segment.href, sourcePath);
				link.addEventListener('click', (event) => {
					event.preventDefault();
					event.stopPropagation();
					void this.app.workspace.openLinkText(
						segment.href,
						sourcePath,
						event.ctrlKey || event.metaKey,
					);
				});
			} else {
				const link = containerEl.createEl('a', {
					attr: {
						href: segment.href,
						rel: 'noopener noreferrer',
						target: '_blank',
					},
					cls: 'tavern-task-link',
					text: unescapeInlineMarkdownText(segment.text),
				});
				link.addEventListener('click', (event) => event.stopPropagation());
			}
		}
	}

	private updateInternalLinkState(link: HTMLElement, target: string, sourcePath: string): void {
		const path = getLinkpath(target);
		if (path === '' || this.app.metadataCache.getFirstLinkpathDest(path, sourcePath)) {
			link.removeClass('is-unresolved');
		} else {
			link.addClass('is-unresolved');
		}
	}

	private async showTaskContextMenu(
		event: MouseEvent,
		task: ProjectBoardTask | undefined,
		list: TaskRowList,
	): Promise<void> {
		event.preventDefault();
		event.stopPropagation();

		const target = { projectPath: task?.projectPath ?? '', id: task?.id ?? '' };
		this.contextMenuTask = target;
		try {
			await this.finishTaskEditing();
			await this.taskMutationQueue;
			await this.deps.dailyLogs?.whenIdle?.();
		} catch {
			return;
		}
		await this.refreshProjects();
		if (this.closed || this.contextMenuTask !== target || !target.id) {
			return;
		}
		const day = this.dailyDay;
		let logExists = false;
		try {
			logExists = Boolean(day && (await this.deps.dailyLogs?.read(day))?.note);
		} catch (error) {
			if (!this.closed && this.contextMenuTask === target && this.dailyDay === day) {
				this.notifyFailure(
					'read Captain’s Log',
					Option.some(errorMessage(error)),
					'Check the daily log folder in settings, then open the menu again.',
				);
			}
		}
		if (this.closed || this.contextMenuTask !== target || this.dailyDay !== day || !target.id) {
			return;
		}
		const current = this.findBoardTask(target.projectPath, target.id);
		if (!current) {
			return;
		}
		const menu = new Menu();
		const inInbox = isInboxPath(this.library, target.projectPath);
		// Inbox tasks are dispatched to projects; they never join the focus queue. A nested focus-queue
		// row is part of its queued ancestor's tree, which leaves the queue only as a whole.
		const inQueuedTree =
			(list === 'focus' && Boolean(this.taskRow(list, current)?.hasClass('is-nested'))) ||
			Option.isSome(this.queuedAncestorOf(current));
		// A done task has no queue toggle either, so its menu offers no queue item.
		if (!inInbox && !inQueuedTree && !current.checked) {
			this.addQueueMenuItem(menu, current);
		}
		menu.addItem((item) => {
			item
				.setTitle('To Captain’s Log')
				.setIcon('notebook-pen')
				.setDisabled(!logExists)
				.onClick(() => void this.sendTaskToLog(target, day));
		});
		if (inInbox) {
			menu.addItem((item) => {
				item
					.setTitle('Move to project…')
					.setIcon('folder-input')
					.setDisabled(
						this.library.projects.length === 0 || !this.deps.dailyLogs?.moveTaskToProjectBacklog,
					)
					.onClick(() => {
						new ProjectSuggestModal(this.app, this.library.projects, (destination) => {
							void this.moveInboxTaskToProject(target, destination.path);
						}).open();
					});
			});
		}
		// Board and inbox rows can also move from the menu, within the same bounds as Alt+Arrow.
		if (list === 'project') {
			this.addMoveMenuItems(menu, current);
		}
		const project = taskNotes(this.library).find(
			(candidate) => candidate.path === target.projectPath,
		);
		const hasChildren = Boolean(project && projectTaskHasChildren(project.note, current.id));
		addTaskDeleteItems(menu, hasChildren, async (mode) => {
			await this.deleteTask(target, mode);
		});
		// The refresh above rebuilt the rows, so find the target's row again before marking it.
		this.contextTarget.mark(menu, this.taskRow(list, current));
		menu.showAtMouseEvent(event);
	}

	private addQueueMenuItem(menu: Menu, task: ProjectBoardTask): void {
		if (this.isTaskSelected(task)) {
			menu.addItem((item) => {
				item
					.setTitle('Remove from focus queue')
					.setIcon('list-minus')
					.onClick(() => {
						void this.removeTaskSelection(task);
					});
			});
			return;
		}
		menu.addItem((item) => {
			item
				.setTitle('Add to focus queue')
				.setIcon('list-plus')
				.onClick(() => {
					void this.addTaskSelection(task);
				});
		});
	}

	private addMoveMenuItems(menu: Menu, task: ProjectBoardTask): void {
		const siblings = projectTasks({ projects: taskNotes(this.library) });
		for (const direction of ['up', 'down'] as const) {
			menu.addItem((item) => {
				item
					.setTitle(`Move ${direction}`)
					.setIcon(`arrow-${direction}`)
					.setDisabled(!hasSiblingToward(siblings, task, direction))
					.onClick(() => {
						const move = (): Promise<void> => this.reorderTask(task, direction);
						void Option.match(Option.fromNullable(this.taskRow('project', task)), {
							onNone: move,
							onSome: (row) =>
								this.keepRowInPlace({ list: 'project', row, swap: true, task }, move),
						});
					});
			});
		}
	}

	private taskRow(list: TaskRowList, task: ProjectBoardTask): HTMLElement | null {
		const id = taskRowId(list, task);
		return (
			taskRowsIn(this.contentEl).find((row) => row.getAttribute('data-tavern-row') === id) ?? null
		);
	}

	private sendTaskToLog(
		target: { projectPath: string; id: string },
		day: string,
	): Promise<boolean> {
		return this.queueProjectMutation(
			[target],
			async () => {
				if (!day || this.dailyDay !== day) {
					throw new Error(
						'The selected day changed. Reopen the task menu to use To Captain’s Log.',
					);
				}
				const task = this.findBoardTask(target.projectPath, target.id);
				if (!task || !this.deps.dailyLogs) {
					throw new Error('The project task is no longer available.');
				}
				const mapping = await this.deps.dailyLogs.sendProjectTaskToLog(day, task);
				this.remapTaskReferences(target.projectPath, mapping);
				this.landAfterRender(this.logRowLanding(task.text), true);
			},
			(subject) => `send ${subject} to Captain’s Log`,
		);
	}

	/** Dispatches an inbox task, with its whole tree, into a project's Backlog. */
	private moveInboxTaskToProject(
		target: { projectPath: string; id: string },
		projectPath: string,
	): Promise<boolean> {
		return this.queueProjectMutation(
			[target],
			() =>
				Effect.runPromise(
					Effect.fromNullable(this.findBoardTask(target.projectPath, target.id)).pipe(
						Effect.mapError(() => new Error('The inbox task is no longer available.')),
						Effect.flatMap((task) =>
							Effect.fromNullable(
								this.deps.dailyLogs?.moveTaskToProjectBacklog?.(task, projectPath),
							).pipe(Effect.mapError(() => new Error('Moving tasks to projects is unavailable.'))),
						),
						Effect.flatMap((move) =>
							Effect.tryPromise({
								catch: (error) => new Error(errorMessage(error)),
								try: () => move,
							}),
						),
						Effect.map((mapping) => {
							this.remapTaskReferences(target.projectPath, mapping);
							this.landAfterRender(this.cardLanding(projectPath), true);
						}),
					),
				),
			(subject) => `move ${subject} to the project`,
		);
	}

	private renderReorderButton(
		containerEl: HTMLElement,
		task: ProjectBoardTask | undefined,
		direction: 'down' | 'up',
	): void {
		const button = focusable(
			containerEl.createEl('button', {
				cls: 'tavern-project-task-reorder-btn',
				// Alt+ArrowUp/Down moves the focused row, so the buttons stay out of the tab order.
				attr: { 'aria-label': `Move task ${direction}`, tabindex: '-1' },
			}),
			direction,
		);
		setIcon(button, this.reorderIcon(direction));
		this.renderEvents.registerDomEvent(button, 'click', (event) => {
			event.stopPropagation();
			void this.keepRowInPlace(
				{ list: 'project', row: containerEl.parentElement!, swap: true, task },
				async () => {
					await this.reorderTask(task, direction);
					// The rebuild dropped focus; return it to the same control on the moved row.
					this.focusReorderButton(task, direction);
				},
			);
		});
	}

	/** The viewport top of each rendered row in a list, by row id. */
	private rowTops(list: TaskRowList): Map<string, number> {
		const prefix = JSON.stringify([list]).slice(0, -1);
		return new Map(
			taskRowsIn(this.contentEl).flatMap((row) =>
				Option.match(
					Option.fromNullable(row.getAttribute('data-tavern-row')).pipe(
						Option.filter((id) => id.startsWith(prefix)),
					),
					{
						onNone: () => [],
						onSome: (id) => [[id, row.getBoundingClientRect().top] as const],
					},
				),
			),
		);
	}

	/**
	 * When scrolling could not return a reordered row to its old place, as at the top of a pane
	 * that cannot scroll further, the swapped rows glide from where they were instead of jumping.
	 * Reduced motion keeps the jump.
	 */
	private glideSwap(list: TaskRowList, moved: string, before: Map<string, number>): void {
		const view = this.contentEl.ownerDocument.defaultView;
		if (
			before.size === 0 ||
			(view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true)
		) {
			return;
		}
		const glides = swapGlides(moved, before, this.rowTops(list));
		// The swap glides once; later rebuilds from the same write only continue it.
		if (glides.length > 0) {
			before.clear();
			this.swapGlide = Option.some({ glides, startedAt: Date.now() });
		}
	}

	/** Runs the current swap glide on this render's rows, continuing where the last render left it. */
	private continueSwapGlide(): void {
		this.swapGlide = Option.filter(
			this.swapGlide,
			({ startedAt }) => Date.now() - startedAt < SWAP_MS,
		);
		Option.map(this.swapGlide, ({ glides, startedAt }) => {
			const rows = new Map(
				taskRowsIn(this.contentEl).map((row) => [row.getAttribute('data-tavern-row') ?? '', row]),
			);
			for (const { key, offset } of glides) {
				Option.map(
					Option.fromNullable(rows.get(key)).pipe(
						Option.filter((row) => typeof row.animate === 'function'),
					),
					(row) =>
						row.animate([{ translate: `0 ${offset}px` }, { translate: '0 0' }], {
							delay: startedAt - Date.now(),
							duration: SWAP_MS,
							easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
						}),
				);
			}
		});
	}

	/**
	 * Runs an action from a row's own control and keeps that row under the pointer through the
	 * rebuilds it causes, so a quick second click lands on the same task.
	 */
	private async keepRowInPlace(
		{
			list,
			row,
			swap = false,
			task,
		}: { list: TaskRowList; row: HTMLElement; swap?: boolean; task: ProjectBoardTask | undefined },
		action: () => Promise<void>,
	): Promise<void> {
		const anchor = Option.map(Option.fromNullable(task), (anchored) => ({
			list,
			task: anchored,
			top: row.getBoundingClientRect().top,
			// A reorder remembers where its list's rows sat, so the swap can glide when scrolling
			// cannot keep the row in place.
			tops: Match.value(swap).pipe(
				Match.when(true, () => this.rowTops(list)),
				Match.orElse(() => new Map<string, number>()),
			),
		}));
		this.rowAnchor = anchor;
		await action();
		if (this.rowAnchor === anchor) {
			this.rowAnchor = Option.none();
		}
	}

	private focusReorderButton(task: ProjectBoardTask | undefined, direction: 'down' | 'up'): void {
		const label = `Move task ${direction}`;
		Option.map(Option.fromNullable(task), (moved) =>
			Array.from(
				this.taskRow('project', moved)?.querySelectorAll<HTMLElement>(
					'.tavern-project-task-reorder-btn',
				) ?? [],
			)
				.find((button) => button.getAttribute('aria-label') === label)
				?.focus({ preventScroll: true }),
		);
	}

	private reorderIcon(direction: 'down' | 'up'): string {
		if (direction === 'up') {
			return 'chevron-up';
		}

		return 'chevron-down';
	}

	private findBoardTask(projectPath: string, taskId: string): ProjectBoardTask | undefined {
		const project = taskNotes(this.library).find((candidate) => candidate.path === projectPath);
		const task = project?.note.sections
			.flatMap((section) => section.tasks)
			.find((candidate) => candidate.id === taskId);
		if (!project || !task) {
			return undefined;
		}
		return { ...task, projectPath, projectTitle: project.title };
	}

	/** Completes a task; resolves whether the write succeeded. */
	private async completeTask(task: ProjectBoardTask | undefined): Promise<boolean> {
		if (task && this.deps.dailyLogs?.setProjectTaskChecked) {
			return this.setProjectTaskChecked(task, true);
		}
		const exit = await Effect.runPromiseExit(completeVaultProjectTask(this.deps.vault, task));
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				`complete ${this.subjectOf(task)}`,
				Option.map(Cause.failureOption(exit.cause), (failure) => failure.message),
				TASK_WRITE_NEXT_STEP,
			);
			Option.map(Option.fromNullable(task), (failed) => this.markWriteFailed(failed));
			/* c8 ignore next -- failure branch + refresh for VaultActionError (added for race/ghost fix); not all failure paths fully branch-covered in unit */
			// Always refresh on VaultActionError (incl. not-found, races) so any ghosts from TOCTOU (RMW between snapshot and op) are cleared. See updateProjectSource.
			await this.refreshProjects();
			return false;
		}
		await this.removeTaskSelection(task);
		await this.refreshProjects();
		return true;
	}

	/**
	 * Completes a task from its row as one gesture: the row is struck through at once and holds
	 * until the write resolves (at least a moment), then collapses while the rows below close the gap.
	 * The lists stay usable throughout; a failed write leaves the row and marks it instead.
	 */
	private async completeFromRow(
		row: HTMLElement,
		task: ProjectBoardTask | undefined,
	): Promise<void> {
		row.addClass('is-completing');
		this.completingRows += 1;
		const [completed] = await Promise.all([
			// A write that rejects counts as failed, so the lists never stay waiting on this row.
			Effect.runPromise(
				Effect.tryPromise(() => this.completeTask(task)).pipe(Effect.orElseSucceed(() => false)),
			),
			Effect.runPromise(Effect.sleep(Duration.millis(COMPLETE_HOLD_MS))),
		]);
		if (completed && row.isConnected && typeof row.animate === 'function') {
			const reduced =
				row.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
				false;
			const leave = rowLeave(row.offsetHeight, reduced);
			row.addClass('is-leaving');
			await Effect.runPromise(
				Effect.tryPromise(() => row.animate(leave.keyframes, leave.options).finished).pipe(
					Effect.ignore,
				),
			);
		}
		if (!completed) {
			row.removeClass('is-completing');
		}
		this.completingRows -= 1;
		if (this.completingRows === 0 && this.renderAfterCompletion) {
			this.renderAfterCompletion = false;
			this.renderShell();
		}
	}

	private setProjectTaskChecked(task: ProjectBoardTask, checked: boolean): Promise<boolean> {
		return this.queueProjectMutation(
			[task],
			async () => {
				const mapping = await this.deps.dailyLogs?.setProjectTaskChecked?.(task, checked);
				this.remapTaskReferences(task.projectPath, mapping);
				if (checked) {
					await this.removeTaskSelection(task);
				}
			},
			(subject) =>
				Option.match(Option.liftPredicate(checked, Boolean), {
					onNone: () => `reopen ${subject}`,
					onSome: () => `complete ${subject}`,
				}),
		);
	}

	private deleteTask(
		target: { projectPath: string; id: string },
		mode: TaskDeleteMode,
	): Promise<boolean> {
		return this.queueProjectMutation(
			[target],
			async () => {
				if (!target.id) {
					return;
				}
				await this.refreshProjects();
				const current = this.findBoardTask(target.projectPath, target.id);
				if (current && this.deps.dailyLogs?.deleteProjectTask) {
					const mapping = await this.deps.dailyLogs.deleteProjectTask(current, mode);
					this.remapTaskReferences(target.projectPath, mapping);
				} else {
					const mapping = await Effect.runPromise(
						deleteVaultProjectTaskPlan(this.deps.vault, current, mode),
					);
					await this.remapEditedTaskKeys(target.projectPath, mapping);
				}
			},
			(subject) => `delete ${subject}`,
		);
	}

	private queueProjectMutation(
		tasks: { projectPath: string; id: string }[],
		action: () => Promise<void>,
		/** What could not be done to the named task, as in `move “Renew domain”`. */
		failed: (subject: string) => string,
	): Promise<boolean> {
		for (const task of tasks) {
			this.pendingTaskReferences.add(task);
		}
		const previous = this.taskMutationQueue;
		const mutation = (async () => {
			await previous;
			let succeeded = false;
			try {
				await this.finishTaskEditing();
				await this.deps.dailyLogs?.whenIdle?.();
				await action();
				succeeded = true;
			} catch (error) {
				this.notifyFailure(
					failed(this.subjectOf(tasks[0])),
					Option.some(errorMessage(error)),
					TASK_WRITE_NEXT_STEP,
				);
				Option.map(Option.fromNullable(tasks[0]), (task) => this.markWriteFailed(task));
			} finally {
				for (const task of tasks) {
					this.pendingTaskReferences.delete(task);
				}
			}
			await this.refreshProjects();
			return succeeded;
		})();
		this.taskMutationQueue = (async () => {
			try {
				await mutation;
			} catch {}
		})();
		return mutation;
	}

	private async editTask(task: ProjectBoardTask | undefined, plan: TaskEditPlan): Promise<void> {
		try {
			if (task && this.deps.dailyLogs?.editProjectTaskPlan) {
				const mapping = await this.deps.dailyLogs.editProjectTaskPlan(task, plan);
				this.remapTaskReferences(task.projectPath, mapping);
			} else {
				const mapping = await Effect.runPromise(
					editVaultProjectTaskPlan(this.deps.vault, task, plan),
				);
				await this.remapEditedTaskKeys(task!.projectPath, mapping);
			}
		} catch (error) {
			if (!this.closed) {
				this.notifyFailure(
					`edit ${this.subjectOf(task)}`,
					Option.some(errorMessage(error)),
					`${TASK_WRITE_NEXT_STEP} Your text is kept.`,
				);
			}
			throw error;
		}
	}

	private async remapEditedTaskKeys(path: string, mapping: Map<string, string>): Promise<void> {
		this.remapTaskReferences(path, mapping);
		const prefix = `${path}::`;
		const keys = this.deps.settings.boardTaskKeys.flatMap((key) => {
			if (!key.startsWith(prefix)) {
				return [key];
			}
			const id = mapping.get(key.slice(prefix.length));
			if (id === '') {
				return [];
			}
			return [`${prefix}${id ?? key.slice(prefix.length)}`];
		});
		await this.updateBoardTaskKeys(keys);
	}

	private remapTaskReferences(path: string, mapping: Map<string, string> | void): void {
		if (!this.unsubscribeTaskReferences) {
			this.applyTaskReferences(path, mapping);
		}
	}

	private applyTaskReferences(path: string, mapping: Map<string, string> | void): void {
		this.pruneTaskReferences();
		const targets = new Set([
			...this.pendingTaskReferences,
			...this.renderedTaskReferences.values(),
		]);
		if (this.contextMenuTask) {
			targets.add(this.contextMenuTask);
		}
		if (this.dailyDragSource) {
			targets.add(this.dailyDragSource.task);
		}
		for (const target of targets) {
			if (target.projectPath === path) {
				target.id = mapping?.get(target.id) ?? target.id;
			}
		}
		// A reorder's remembered row tops follow the moved rows to their new ids, so the swap can
		// still find where each row was.
		Option.map(
			Option.all([
				this.rowAnchor,
				Option.liftPredicate(mapping, (map): map is Map<string, string> => map instanceof Map),
			]),
			([{ list, tops }, renamed]) => {
				const next = renameTops(tops, renamed, (id) => rowId(list, selectionKey(path, id)));
				tops.clear();
				for (const [key, top] of next) {
					tops.set(key, top);
				}
			},
		);
	}

	private pruneTaskReferences(): void {
		for (const [label] of this.renderedTaskReferences) {
			if (!this.contentEl.contains(label)) {
				this.renderedTaskReferences.delete(label);
			}
		}
	}

	private async moveTask(task: ProjectBoardTask, targetSectionName: string): Promise<void> {
		if (task.sectionName === targetSectionName) {
			return;
		}

		if (this.deps.dailyLogs?.moveProjectTask) {
			await this.queueProjectMutation(
				[task],
				async () => {
					const mapping = await this.deps.dailyLogs?.moveProjectTask?.(task, targetSectionName);
					this.remapTaskReferences(task.projectPath, mapping);
					this.landAfterRender(this.taskRowLanding(['project'], task));
				},
				(subject) => `move ${subject}`,
			);
			return;
		}

		const exit = await Effect.runPromiseExit(
			moveVaultProjectTask(this.deps.vault, task, targetSectionName),
		);
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				`move ${this.subjectOf(task)}`,
				Option.map(Cause.failureOption(exit.cause), (failure) => failure.message),
				TASK_WRITE_NEXT_STEP,
			);
			this.markWriteFailed(task);
			// Always refresh on VaultActionError (incl. not-found, races) so any ghosts from TOCTOU (RMW between snapshot and op) are cleared. See updateProjectSource.
			await this.refreshProjects();
			return;
		}
		this.landAfterRender(this.taskRowLanding(['project'], task));
		await this.refreshProjects();
	}

	private async moveTaskToPosition(
		sourceTask: ProjectBoardTask,
		targetTask: ProjectBoardTask | undefined,
		placement: 'after' | 'before' | 'child',
	): Promise<void> {
		if (sourceTask.id === targetTask?.id || sourceTask.projectPath !== targetTask?.projectPath) {
			return;
		}

		if (targetTask && this.deps.dailyLogs?.moveProjectTaskToPosition) {
			await this.queueProjectMutation(
				[sourceTask, targetTask],
				async () => {
					const mapping = await this.deps.dailyLogs?.moveProjectTaskToPosition?.(
						sourceTask,
						targetTask,
						placement,
					);
					this.remapTaskReferences(sourceTask.projectPath, mapping);
					this.landAfterRender(this.taskRowLanding(['project'], sourceTask));
				},
				(subject) => `move ${subject}`,
			);
			return;
		}

		const exit = await Effect.runPromiseExit(
			moveVaultProjectTaskToPosition({
				placement,
				sourceTask,
				targetTask,
				vault: this.deps.vault,
			}),
		);
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				`move ${this.subjectOf(sourceTask)}`,
				Option.map(Cause.failureOption(exit.cause), (failure) => failure.message),
				TASK_WRITE_NEXT_STEP,
			);
			this.markWriteFailed(sourceTask);
			// Always refresh on VaultActionError (incl. not-found, races) so any ghosts from TOCTOU (RMW between snapshot and op) are cleared. See updateProjectSource.
			await this.refreshProjects();
			return;
		}
		this.landAfterRender(this.taskRowLanding(['project'], sourceTask));
		await this.refreshProjects();
	}

	private async reorderTask(
		task: ProjectBoardTask | undefined,
		direction: 'down' | 'up',
	): Promise<void> {
		if (task && this.deps.dailyLogs?.reorderProjectTask) {
			await this.queueProjectMutation(
				[task],
				async () => {
					const mapping = await this.deps.dailyLogs?.reorderProjectTask?.(task, direction);
					this.remapTaskReferences(task.projectPath, mapping);
				},
				(subject) => `reorder ${subject}`,
			);
			return;
		}

		const exit = await Effect.runPromiseExit(
			reorderVaultProjectTask(this.deps.vault, task, direction),
		);
		if (Exit.isFailure(exit)) {
			this.notifyFailure(
				`reorder ${this.subjectOf(task)}`,
				Option.map(Cause.failureOption(exit.cause), (failure) => failure.message),
				TASK_WRITE_NEXT_STEP,
			);
			Option.map(Option.fromNullable(task), (failed) => this.markWriteFailed(failed));
			// Always refresh on VaultActionError (incl. not-found, races) so any ghosts from TOCTOU (RMW between snapshot and op) are cleared. See updateProjectSource.
			await this.refreshProjects();
			return;
		}
		await this.refreshProjects();
	}

	private renderFocusQueue(containerEl: HTMLElement): void {
		const selectedTasks = filterTasks(this.boardModel().focusTasks, this.globalTaskQuery);
		const queue = containerEl.createDiv('tavern-focus-queue');
		if (selectedTasks.length > 0) {
			queue.addClass('has-tasks');
		}
		this.renderEvents.registerDomEvent(queue, 'dragover', (event) => {
			this.markDropTarget(event, queue);
		});
		this.renderEvents.registerDomEvent(queue, 'dragleave', () => {
			this.clearDropTarget(queue);
		});
		this.renderEvents.registerDomEvent(queue, 'drop', (event) => {
			event.preventDefault();
			this.clearDropTarget(queue);
			const draggedQueueKey = event.dataTransfer?.getData(QUEUE_KEY_MIME) ?? '';
			if (draggedQueueKey.length === 0) {
				void this.addTaskSelection(this.taskFromDrop(event));
			}
		});
		const header = focusable(
			queue.createEl('button', {
				cls: 'tavern-focus-queue-header',
				attr: { 'aria-expanded': String(!this.focusQueueCollapsed) },
			}),
			'fq-header',
		);
		const heading = header.createSpan('tavern-focus-queue-heading');
		this.drawChevron(
			heading.createSpan('tavern-focus-queue-chevron'),
			'fq-header',
			!this.focusQueueCollapsed,
		);
		const queueTitle = heading.createSpan({ cls: 'tavern-focus-queue-title', text: 'Focus queue' });
		// Named by its visible title, so hovering it shows no tooltip; aria-expanded gives the state.
		this.labels.label(header, [queueTitle]);
		header.createSpan({ cls: 'tavern-meta-item', text: countLabel(selectedTasks.length, 'task') });
		this.renderEvents.registerDomEvent(header, 'click', (event) => {
			this.turnChevronOnRender('fq-header', event);
			this.focusQueueCollapsed = !this.focusQueueCollapsed;
			this.renderShell();
		});
		if (this.focusQueueCollapsed) {
			return;
		}
		const body = queue.createDiv('tavern-focus-queue-body');

		if (selectedTasks.length === 0) {
			const empty = body.createDiv('tavern-focus-empty');
			setIcon(empty.createSpan('tavern-focus-empty-icon'), 'list-plus');
			empty.createSpan({ text: 'Nothing queued yet. Press Q on a task to add it here.' });
			return;
		}

		const ancestors = this.taskAncestry();
		const depths = relativeTaskDepths(
			selectedTasks.map((task) => ({
				ancestorKeys: new Set((ancestors.get(taskSelectionKey(task)) ?? []).map(taskSelectionKey)),
				key: taskSelectionKey(task),
			})),
		);
		const queueRows = selectedTasks.map((task, index) => ({
			depth: depths[index] ?? 0,
			key: taskSelectionKey(task),
		}));
		const rowEls: HTMLElement[] = [];
		for (const [index, task] of selectedTasks.entries()) {
			// A row nests only under a queued ancestor shown above it; otherwise it names its parent.
			const depth = depths[index] ?? 0;
			const row = body.createDiv('tavern-focus-task');
			rowEls.push(row);
			row.setAttribute('data-tavern-row', taskRowId('focus', task));
			row.setAttribute(FOCUS_HOME, 'fq-header');
			this.rowTasks.set(row, { list: 'focus', task });
			this.renderEvents.registerDomEvent(row, 'contextmenu', (event) => {
				void this.showTaskContextMenu(event, task, 'focus');
			});
			this.applyTaskNesting(row, depth);
			/* c8 ignore next -- focus queue done de-emphasize (similar covered in project sections test; branch listed) */
			if (task.checked) {
				row.addClass('is-done');
			}
			// Only top-level rows move, carrying their tree; a nested row has no handle to pull it out.
			const handle = Option.liftPredicate(depth, (level) => level === 0).pipe(
				Option.map(() =>
					this.renderTaskDragHandle(row, (event) => {
						event.dataTransfer?.setData(QUEUE_KEY_MIME, taskSelectionKey(task));
						this.queueDragIndex = Option.some(index);
						this.setDailySource(event, task);
					}),
				),
			);
			Option.map(handle, (grip) =>
				this.renderEvents.registerDomEvent(grip, 'dragend', () => {
					this.queueDragIndex = Option.none();
				}),
			);
			// The cue shows where the tree will land: before or after the top-level block under the pointer.
			const dropTarget = (event: DragEvent): Option.Option<QueueDrop> => {
				const rect = row.getBoundingClientRect();
				return queueDropTarget(depths, index, event.clientY - rect.top < rect.height / 2);
			};
			this.renderEvents.registerDomEvent(row, 'dragover', (event) => {
				event.preventDefault();
				this.clearQueueDropLine(rowEls);
				Option.map(
					Option.filter(dropTarget(event), (drop) =>
						Option.match(this.queueDragIndex, {
							onNone: () => true,
							// Dropping a block onto itself changes nothing, so it shows no line.
							onSome: (dragged) => dragged < drop.block.start || dragged >= drop.block.end,
						}),
					),
					(drop) => this.showQueueDropLine(rowEls, drop),
				);
			});
			this.renderEvents.registerDomEvent(row, 'dragleave', () => {
				this.clearQueueDropLine(rowEls);
			});
			this.renderEvents.registerDomEvent(row, 'drop', (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.clearQueueDropLine(rowEls);
				Option.map(dropTarget(event), (drop) => {
					const before = queueRows.slice(drop.before.start, drop.before.end).map(({ key }) => key);
					void this.placeDroppedTask(event, before);
				});
			});
			const checkbox = focusable(row.createEl('input', { type: 'checkbox' }), 'check');
			checkbox.checked = task.checked;
			this.renderEvents.registerDomEvent(checkbox, 'change', () => {
				if (checkbox.checked) {
					void this.completeFromRow(row, task);
				}
			});
			const content = row.createSpan('tavern-focus-task-content');
			const text = this.renderEditableTaskText(content, task.text, { task, depth });
			this.labels.label(checkbox, ['Complete', text]);
			Option.map(handle, (grip) => this.labels.label(grip, ['Drag', text]));
			content.createSpan({
				cls: 'tavern-focus-task-project',
				text: taskBreadcrumb(
					task.projectTitle,
					this.parentText(task).pipe(Option.filter(() => depth === 0)),
				),
			});
			// Like moving, removal happens at the top-level row: a nested row is part of its queued
			// ancestor's tree, so it has no Remove control and Q does nothing on it.
			const remove = Option.some((): Promise<void> => this.removeTaskSelection(task)).pipe(
				Option.filter(() => depth === 0 && Option.isNone(this.queuedAncestorOf(task))),
			);
			Option.map(remove, (removeTree) => this.renderQueueRemove(row, removeTree));
			this.bindRowShortcuts(row, {
				// Only top-level rows move; nested rows follow their note order.
				move: Option.some(depth).pipe(
					Option.filter((level) => level === 0),
					Option.as((direction: 'down' | 'up') =>
						Option.match(queueMove(queueRows, taskSelectionKey(task), direction), {
							onNone: () => Promise.resolve(),
							onSome: ({ source, target }) =>
								this.keepRowInPlace({ list: 'focus', row, swap: true, task }, () =>
									this.reorderTaskSelection(source, target),
								),
						}),
					),
				),
				toggleQueue: remove,
			});
		}
	}

	private renderQueueRemove(row: HTMLElement, remove: () => Promise<void>): void {
		const removeButton = focusable(
			row.createEl('button', {
				cls: 'tavern-project-task-pin tavern-queue-toggle tavern-queue-toggle-remove',
			}),
			'queue',
		);
		setIcon(removeButton.createSpan('tavern-queue-toggle-icon'), 'x');
		removeButton.setAttribute('aria-keyshortcuts', 'Q');
		// Named without the shortcut; the tooltip (Obsidian's aria-label) also shows the key.
		this.labels.label(removeButton, ['Remove from focus queue']);
		setTooltip(removeButton, 'Remove from focus queue (Q)');
		this.renderEvents.registerDomEvent(removeButton, 'click', (event) => {
			// The next row slides under the pointer, so the second click of a quick double click is
			// not a request to remove that task too.
			if (event.detail > SINGLE_CLICK) {
				return;
			}
			void remove();
		});
	}

	/** Whether a task is in the focus queue, selected itself or through a queued ancestor's tree. */
	private isTaskSelected(task: ProjectBoardTask | undefined): boolean {
		return Option.fromNullable(task).pipe(
			Option.filter((queued) => taskSelectionKey(queued).length > 0),
			Option.exists(
				(queued) =>
					this.deps.settings.boardTaskKeys.includes(taskSelectionKey(queued)) ||
					Option.isSome(this.queuedAncestorOf(queued)),
			),
		);
	}

	private async toggleTaskSelection(task: ProjectBoardTask | undefined): Promise<void> {
		const keys = this.taskTreeSelectionKeys(task);
		if (keys.length === 0) {
			return;
		}

		// The toggle follows the task's own pressed state, so a parent with a queued child is queued.
		this.deps.settings.boardTaskKeys = toggleTaskTree(
			this.deps.settings.boardTaskKeys,
			taskSelectionKey(task),
			keys,
		);
		await this.deps.saveSettings();
		if (this.deps.settings.boardTaskKeys.includes(taskSelectionKey(task))) {
			Option.map(Option.fromNullable(keys[0]), (key) =>
				this.landAfterRender(this.queueRowLanding(key)),
			);
		}
		this.renderShell();
	}

	private async addTaskSelection(task: ProjectBoardTask | undefined): Promise<void> {
		const current = this.deps.settings.boardTaskKeys;
		// The tree joins as one block, taking in any part of it that was queued before.
		const tree = this.taskTreeSelectionKeys(task);
		const next = queueTaskTree(current, tree);
		if (next.length === current.length && next.every((key, index) => key === current[index])) {
			return;
		}

		this.deps.settings.boardTaskKeys = next;
		await this.deps.saveSettings();
		Option.map(Option.fromNullable(tree[0]), (key) =>
			this.landAfterRender(this.queueRowLanding(key)),
		);
		this.renderShell();
	}

	private async removeTaskSelection(task: ProjectBoardTask | undefined): Promise<void> {
		const keys = this.taskTreeSelectionKeys(task);
		if (keys.length === 0) {
			return;
		}

		this.deps.settings.boardTaskKeys = this.deps.settings.boardTaskKeys.filter(
			(key) => !keys.includes(key),
		);
		await this.deps.saveSettings();
		this.renderShell();
	}

	private async reorderTaskSelection(sourceKey: string, targetKey: string): Promise<void> {
		if (sourceKey.length === 0 || targetKey.length === 0 || sourceKey === targetKey) {
			return;
		}

		const sourceTask = this.taskFromSelectionKey(sourceKey);
		const sourceKeys = this.taskTreeSelectionKeys(sourceTask).filter((key) =>
			this.deps.settings.boardTaskKeys.includes(key),
		);
		if (sourceKeys.length === 0 || sourceKeys.includes(targetKey)) {
			return;
		}

		const keys = this.deps.settings.boardTaskKeys.filter((key) => !sourceKeys.includes(key));
		const targetIndex = keys.indexOf(targetKey);
		if (targetIndex < 0) {
			return;
		}

		keys.splice(targetIndex, 0, ...sourceKeys);
		this.deps.settings.boardTaskKeys = keys;
		await this.deps.saveSettings();
		this.renderShell();
	}

	private taskTreeSelectionKeys(task: ProjectBoardTask | undefined): string[] {
		if (!task) {
			return [];
		}

		return taskTreeKeys(projectTasks(this.library), task);
	}

	private taskFromSelectionKey(key: string): ProjectBoardTask | undefined {
		return projectTasks(this.library).find((task) => taskSelectionKey(task) === key);
	}

	private taskFromDrop(event: DragEvent): ProjectBoardTask | undefined {
		const key = event.dataTransfer?.getData(TASK_QUEUE_KEY_MIME) ?? '';
		return projectTasks(this.library).find((task) => taskSelectionKey(task) === key);
	}

	private projectTaskFromDrop(projectPath: string, event: DragEvent): ProjectBoardTask | undefined {
		const taskId = event.dataTransfer?.getData(TASK_ID_MIME) ?? '';
		return projectTasks({ projects: taskNotes(this.library) }).find(
			(item) => item.projectPath === projectPath && item.id === taskId,
		);
	}

	private markDropTarget(event: DragEvent, target: HTMLElement): void {
		event.preventDefault();
		target.addClass('is-drop-target');
	}

	private clearDropTarget(target: HTMLElement): void {
		target.removeClass('is-drop-target');
	}

	private markTaskDropTarget(event: DragEvent, target: HTMLElement): void {
		event.preventDefault();
		this.clearTaskDropTarget(target);
		this.dropLineRow = showTaskDropLine(
			target,
			taskDropPlacement(target, event, renderedIndent(target)),
		);
	}

	private clearTaskDropTarget(target: HTMLElement): void {
		clearTaskDropLine(target);
		if (this.dropLineRow) {
			clearTaskDropLine(this.dropLineRow);
		}
		this.dropLineRow = undefined;
	}

	/** Draws the focus queue's drop line: above the target block, or under its last row. */
	private showQueueDropLine(rows: readonly HTMLElement[], drop: QueueDrop): void {
		Option.map(Option.fromNullable(rows[drop.block.start]), (first) => {
			this.dropLineRow = showTaskDropLine(first, drop.placement);
		});
	}

	private clearQueueDropLine(rows: readonly HTMLElement[]): void {
		for (const row of rows) {
			clearTaskDropLine(row);
		}
		this.dropLineRow = undefined;
	}

	/**
	 * Places a task dropped on a focus-queue row before the given rows' block, or last: a queue row
	 * moves with its queued tree, and any other task joins the queue there with its whole tree.
	 */
	private async placeDroppedTask(event: DragEvent, before: readonly string[]): Promise<void> {
		const queueKey = event.dataTransfer?.getData(QUEUE_KEY_MIME) ?? '';
		const current = this.deps.settings.boardTaskKeys;
		const tree = Option.match(
			Option.liftPredicate(queueKey, (key) => key.length > 0),
			{
				onNone: () => this.taskTreeSelectionKeys(this.taskFromDrop(event)),
				onSome: (key) =>
					this.taskTreeSelectionKeys(this.taskFromSelectionKey(key)).filter((treeKey) =>
						current.includes(treeKey),
					),
			},
		);
		if (tree.length === 0 || tree.some((key) => before.includes(key))) {
			return;
		}
		const next = placeTaskTree(current, tree, before);
		if (next.length === current.length && next.every((key, index) => key === current[index])) {
			return;
		}
		this.deps.settings.boardTaskKeys = next;
		await this.deps.saveSettings();
		Option.map(Option.fromNullable(tree[0]), (key) =>
			this.landAfterRender(this.queueRowLanding(key)),
		);
		this.renderShell();
	}

	private boardModel() {
		const cached = this.boardCache;
		if (
			cached?.library === this.library &&
			cached.keys === this.deps.settings.boardTaskKeys &&
			cached.path === this.selectedPath
		) {
			return cached.model;
		}
		const model = createProjectBoardModel({
			boardTaskKeys: this.deps.settings.boardTaskKeys,
			library: this.library,
			query: '',
			selectedPath: this.selectedPath,
		});
		this.boardCache = {
			library: this.library,
			keys: this.deps.settings.boardTaskKeys,
			path: this.selectedPath,
			model,
		};
		return model;
	}

	private createResizeHandle(
		container: HTMLElement,
		panel: HTMLElement,
		config: ResizeConfig,
	): HTMLElement {
		const handle = container.createDiv('tavern-resize-handle');
		// A separator the keyboard can move too: Left and Right resize the pane a step at a time.
		handle.setAttribute('role', 'separator');
		handle.setAttribute('aria-orientation', 'vertical');
		handle.setAttribute('tabindex', '0');
		handle.setAttribute('aria-valuemin', String(config.min));
		this.labels.label(handle, [config.label]);
		let startX = 0;
		let startWidth = 0;
		let max = 0;
		let isResizing = false;
		const currentWidth = () =>
			parseInt(container.style.getPropertyValue(config.cssVar)) || panel.offsetWidth;
		const showValue = () => {
			handle.setAttribute('aria-valuenow', String(Math.round(currentWidth())));
			handle.setAttribute('aria-valuemax', String(Math.round(Math.max(config.min, config.max()))));
		};
		const setWidth = (width: number) => {
			container.style.setProperty(config.cssVar, `${width}px`);
			if (config.activeClass) {
				container.addClass(config.activeClass);
			}
			showValue();
		};
		// The width the user last chose. The pane shows it kept within the limits the current room
		// allows, so a pane squeezed by a smaller window grows back to it when the room returns.
		let preference = savedWidth(this.deps.settings[config.setting]);
		const fitPreference = () =>
			Option.map(preference, (width) => {
				const fitted = resizedWidth({
					direction: config.direction,
					// Before layout there is no room to measure, so only the minimum applies.
					max: Option.liftPredicate(container.offsetWidth, (room) => room > 0).pipe(
						Option.map(() => config.max()),
						Option.getOrElse(() => Number.NaN),
					),
					min: config.min,
					pointerTravel: 0,
					startWidth: width,
				});
				if (container.style.getPropertyValue(config.cssVar) !== `${fitted}px`) {
					setWidth(fitted);
				}
			});
		// Whether the current drag or key press has moved the divider. Only a gesture that moved it
		// sets a width to keep; a click, or a key press at a limit, leaves the saved width alone.
		let moved = false;
		// The moved width is the preference at once, so a re-fit during the gesture keeps it.
		const moveTo = (width: number) => {
			if (width !== currentWidth()) {
				moved = true;
				preference = Option.some(width);
				setWidth(width);
			}
		};
		// Saves the width the user set, once the drag or key press that set it ends.
		const remember = () => {
			if (!moved) {
				return;
			}
			moved = false;
			const width = currentWidth();
			if (this.deps.settings[config.setting] !== width) {
				this.deps.settings[config.setting] = width;
				void this.deps.saveSettings();
			}
		};

		const onMouseMove = (event: MouseEvent) => {
			/* c8 ignore next -- early return guard for inactive resize; covered by the active drag path in test */
			if (!isResizing) {
				return;
			}
			moveTo(
				resizedWidth({
					direction: config.direction,
					max,
					min: config.min,
					pointerTravel: event.clientX - startX,
					startWidth,
				}),
			);
		};

		// The value is there from the start and follows the pane as the window or layout resizes it.
		fitPreference();
		showValue();
		Option.map(
			Option.fromNullable(container.ownerDocument.defaultView?.ResizeObserver),
			(Observer) => {
				const observer = new Observer(() => {
					fitPreference();
					showValue();
				});
				observer.observe(panel);
				observer.observe(container);
				this.register(() => observer.disconnect());
			},
		);
		this.renderEvents.registerDomEvent(handle, 'focus', showValue);
		this.renderEvents.registerDomEvent(handle, 'keydown', (event: KeyboardEvent) => {
			Option.map(keyTravel(event.key), (pointerTravel) => {
				event.preventDefault();
				moveTo(
					resizedWidth({
						direction: config.direction,
						max: config.max(),
						min: config.min,
						pointerTravel,
						startWidth: currentWidth(),
					}),
				);
			});
		});
		this.renderEvents.registerDomEvent(handle, 'keyup', (event: KeyboardEvent) => {
			Option.map(keyTravel(event.key), remember);
		});

		this.renderEvents.registerDomEvent(handle, 'mousedown', (event: MouseEvent) => {
			event.preventDefault();
			this.dragCleanup?.();
			startX = event.clientX;
			max = config.max();
			startWidth = currentWidth();
			moved = false;
			handle.addClass('is-dragging');
			isResizing = true;
			const dragEvents = this.addChild(new Component());
			const stopResize = () => {
				isResizing = false;
				handle.removeClass('is-dragging');
				this.removeChild(dragEvents);
				this.dragCleanup = null;
			};
			dragEvents.registerDomEvent(container.ownerDocument, 'mousemove', onMouseMove);
			dragEvents.registerDomEvent(container.ownerDocument, 'mouseup', () => {
				stopResize();
				remember();
			});
			this.dragCleanup = stopResize;
		});

		return handle;
	}
}

const failureMessage = (cause: Cause.Cause<{ message: string }>): string =>
	Option.match(Cause.failureOption(cause), {
		onNone: () => 'Unknown error',
		onSome: (error) => error.message,
	});

type InlineMarkdownSegment =
	| {
			text: string;
			type: 'text';
	  }
	| {
			href: string;
			text: string;
			type: 'link' | 'internal';
	  };

const MARKDOWN_LINK_PATTERN =
	/\\.|(`+)([^\n]*?)\1|\[\[([^\]\n]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
const INLINE_MARKDOWN_ESCAPE_PATTERN = /\\([\\`*_[\]{}()#+\-.!|>])/g;

const unescapeInlineMarkdownText = (text: string): string =>
	text.replace(INLINE_MARKDOWN_ESCAPE_PATTERN, '$1');

/** Task text as it reads on screen, without link markup, for plain-text labels. */
const plainTaskText = (text: string): string =>
	inlineMarkdownLinkSegments(text)
		.map((segment) => {
			if (segment.type === 'internal') {
				return segment.text;
			}
			return unescapeInlineMarkdownText(segment.text);
		})
		.join('') || text;

const inlineMarkdownLinkSegments = (text: string): InlineMarkdownSegment[] => {
	const segments: InlineMarkdownSegment[] = [];
	let cursor = 0;

	for (const match of text.matchAll(MARKDOWN_LINK_PATTERN)) {
		const [raw, , , wiki, label, href] = match;
		if ((wiki && !(match.index && text[match.index - 1] === '!')) || (label && href)) {
			const index = match.index ?? 0;
			if (index > cursor) {
				segments.push({ text: text.slice(cursor, index), type: 'text' });
			}
			if (wiki) {
				const [target, alias] = wiki.split('|', 2);
				segments.push({ href: target!, text: alias ?? target!, type: 'internal' });
			} else {
				segments.push({ href: href!, text: label!, type: 'link' });
			}
			cursor = index + raw.length;
		}
	}

	if (segments.length === 0) {
		return [];
	}
	if (cursor < text.length) {
		segments.push({ text: text.slice(cursor), type: 'text' });
	}

	return segments;
};

export { TAVERN_VIEW_TYPE, TavernView };
