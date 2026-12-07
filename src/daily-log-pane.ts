/* eslint-disable eslint/max-statements, eslint/no-magic-numbers, eslint/no-ternary */
import { Match, Option } from 'effect';
import { errorMessage, noteFailureNotice, TASK_WRITE_NEXT_STEP } from './notice-text';
import { Component, Menu, Notice, setIcon, setTooltip } from 'obsidian';
import type {
	DailyLogController,
	DailyLogDropTarget,
	DailyLogSnapshot,
} from './daily-log-controller';
import { shiftDay, type DailyNote, type DailyTask } from './daily-note';
import {
	dailyDateCompactLabel,
	dailyDateLabel,
	dailyDateShortLabel,
	dailyEmptyLabel,
} from './daily-date';
import { activeFilter, filterNoMatchLabel } from './filter-empty';
import { headingCountLabels, headingTaskCounts } from './daily-heading-counts';
import { filterTasks, type ProjectBoardTask } from './project-library';
import { addTaskDeleteItems, ContextTarget } from './task-context-menu';
import { captureFocus, FOCUS_HOME, FOCUS_KEY, restoreFocus, revealFocus } from './focus-retention';
import {
	clearTaskDropLine,
	endRowDrag,
	showTaskDropLine,
	startRowDrag,
	taskDropPlacement,
	taskNestingDepth,
} from './task-drag';
import { taskHasChildren, type TaskEditPlan } from './task-edit';
import type { LabelPart } from './row-labels';

/** What to do after Create log fails: every cause lies in Templater or the template setting. */
const CREATE_LOG_NEXT_STEP =
	'Check Templater and the daily log template in settings, then try again.';

interface DailyLogPaneOptions {
	/** The configured app name that failure notices start with. */
	appName(): string;
	/** Asks for the log copy of a task dropped from a project, by its text, to be highlighted. */
	landInLog(text: string): void;
	/** Runs after the log draws its rows, so a pending landing can find its row. */
	onRendered(): void;
	day: string;
	query: string;
	onStateChange(state: { day: string; query: string }): void;
	onChanged(): Promise<void>;
	isEditing(): boolean;
	backlogProjectPath(): string | undefined;
	finishEditing(): Promise<void>;
	bindCapture(
		row: HTMLElement,
		input: HTMLInputElement,
		onSave: (plan: TaskEditPlan) => Promise<void>,
	): unknown;
	projectTaskFromDrop(event: DragEvent): ProjectBoardTask | undefined;
	renderTaskText(
		container: HTMLElement,
		text: string,
		options: { depth: number; sourcePath: string; onSave: (plan: TaskEditPlan) => Promise<void> },
	): HTMLElement;
	/** Names a row control from hidden words and the row's visible text, without a tooltip. */
	labelControl(element: HTMLElement, parts: readonly LabelPart[]): void;
	renderText(container: HTMLElement, text: string, path: string): void;
	/** The display name of a project note, for a linked copy's marker. */
	projectTitle(path: string): string;
	refreshLinks(container: HTMLElement, path: string): void;
}

type DailyTaskReference = { day: string; id: string };
type DailyDropTarget = { task: DailyTaskReference; placement: DailyLogDropTarget['placement'] };

const DAILY_TASK_MIME = 'application/x-tavern-daily-task';
const DAILY_SOURCE_MIME = 'application/x-tavern-daily-source';
const DAILY_INDENT = { maxDepth: 8, step: 17 };
/** The heading level of a daily note's work lists, such as Plan. */
const PLAN_LEVEL = 3;

/** Tags a control with what it does, so keyboard focus can find it again after a rebuild. */
const focusable = <Element extends HTMLElement>(element: Element, key: string): Element => {
	element.setAttribute(FOCUS_KEY, key);
	return element;
};

class DailyLogPane extends Component {
	private day: string;
	private query: string;
	private active = true;
	private revision = 0;
	private note: DailyNote | null = null;
	private moveButton: HTMLButtonElement | undefined = undefined;
	private todayButton: HTMLButtonElement | undefined = undefined;
	private notePath = '';
	private readonly taskReferencesSubscribed: boolean;
	private renderedLayout = '';
	private errorEl: HTMLElement | undefined;
	/** Whether the shown error is a Create log failure, which a note for the day resolves. */
	private errorIsCreate = false;
	private readonly taskRows = new Map<
		string,
		{ row: HTMLElement; checkbox: HTMLInputElement; label: HTMLElement }
	>();
	private readonly pendingTaskReferences = new Set<DailyTaskReference>();
	/** The count chip of each rendered Plan-level heading, by the heading's line. */
	private readonly headingChips = new Map<number, { shown: HTMLElement; spoken: HTMLElement }>();
	private contextMenuTask: DailyTaskReference | undefined;
	private draggedTask: DailyTaskReference | undefined;
	/** The row drawing the current drop line, when it is not the row under the pointer. */
	private dropLineRow: HTMLElement | undefined;
	private draggedTaskPayload = '';
	private readonly renderedTaskReferences = new Set<DailyTaskReference>();
	private taskMutationQueue = Promise.resolve();
	private contentEvents: Component;
	private readonly header: HTMLElement;
	/** Day actions below the filter, after Today in tab order, so they never push the header. */
	private readonly actions: HTMLElement;
	private readonly panel: HTMLElement;
	private readonly content: HTMLElement;
	private readonly itemsEl: HTMLElement;
	private readonly filterInput: HTMLInputElement;
	private readonly contextTarget: ContextTarget;
	private captureRow: HTMLElement | undefined;
	/** The day and text each rendered task row shows, as keyboard focus recognises it. */
	private rowTexts = new WeakMap<HTMLElement, string>();
	private readonly rowFocusIdentity = (row: HTMLElement): Option.Option<string> =>
		Option.fromNullable(this.rowTexts.get(row));

	constructor(
		container: HTMLElement,
		private readonly controller: DailyLogController,
		private readonly options: DailyLogPaneOptions,
	) {
		super();
		this.contentEvents = this.addChild(new Component());
		this.day = options.day;
		this.query = options.query;
		const unsubscribe = this.controller.onTaskReferencesChanged?.((path, mapping, kind) => {
			if (kind === 'daily' && path === this.notePath) {
				this.applyTaskReferences(this.day, mapping);
			}
		});
		this.taskReferencesSubscribed = Boolean(unsubscribe);
		if (unsubscribe) {
			this.register(unsubscribe);
		}
		container.addClass('tavern-daily-panel');
		container.setAttribute('role', 'region');
		this.panel = container;
		this.header = container.createDiv('tavern-daily-header');
		const filter = container.createDiv('tavern-daily-filter');
		const input = filter.createEl('input', {
			cls: 'tavern-search-input',
			type: 'search',
			attr: { placeholder: 'Search log…' },
		});
		// A labelledby name: an aria-label would echo the placeholder as a hover tooltip.
		this.options.labelControl(input, ['Search log']);
		input.value = this.query;
		this.filterInput = input;
		this.registerDomEvent(input, 'input', () => {
			this.query = input.value;
			this.publishState();
			this.renderContent();
		});
		this.actions = container.createDiv('tavern-daily-actions');
		this.content = container.createDiv('tavern-daily-content');
		this.itemsEl = this.content.createDiv('tavern-daily-items');
		this.contextTarget = new ContextTarget(
			this.content,
			(root) => Array.from(root.querySelectorAll<HTMLElement>('.tavern-daily-task')),
			this.rowFocusIdentity,
		);
		this.renderHeader();
		this.registerDrop(this.content, undefined, this);
		this.register(() => {
			this.active = false;
			this.revision += 1;
		});
	}

	async refresh(): Promise<void> {
		const revision = ++this.revision;
		const { day } = this;
		try {
			const snapshot = await this.controller.read(day);
			if (!this.active || revision !== this.revision) {
				return;
			}
			this.note = snapshot.note;
			this.updateMoveButton();
			this.notePath = snapshot.path;
			this.renderContent();
		} catch (error) {
			if (this.active && revision === this.revision) {
				this.showError(error);
			}
		}
	}

	private publishState(): void {
		this.options.onStateChange({ day: this.day, query: this.query });
	}

	private updateMoveButton(): void {
		if (this.moveButton) {
			const hidden = !this.note?.tasks.some((task) => !task.checked);
			// A focused bulk move that has nothing left to move hands focus to Today.
			if (hidden && this.moveButton.ownerDocument.activeElement === this.moveButton) {
				this.todayButton?.focus({ preventScroll: true });
			}
			this.moveButton.hidden = hidden;
		}
	}

	private renderHeader(): void {
		const focus = captureFocus(this.header, this.rowFocusIdentity);
		const actionFocus = captureFocus(this.actions, this.rowFocusIdentity);
		this.header.empty();
		this.actions.empty();
		this.moveButton = undefined;
		const title = this.header.createEl('h2', { cls: 'tavern-detail-title', text: 'Captain’s Log' });
		this.options.labelControl(this.panel, [title]);
		const nav = this.header.createEl('nav', { cls: 'tavern-daily-date-nav' });
		// Named without a tooltip, which would cover the date and Today.
		this.options.labelControl(nav, ['Daily note navigation']);
		// The arrows come first and sit together, so they never move as the date's width changes.
		const steps = nav.createDiv('tavern-daily-steps');
		const previous = focusable(
			steps.createEl('button', {
				cls: 'tavern-daily-date-step',
				attr: { 'aria-label': 'Previous day' },
			}),
			'daily:previous',
		);
		setIcon(previous, 'chevron-left');
		const next = focusable(
			steps.createEl('button', {
				cls: 'tavern-daily-date-step',
				attr: { 'aria-label': 'Next day' },
			}),
			'daily:next',
		);
		setIcon(next, 'chevron-right');
		// A narrow log swaps the long date for an abbreviated one rather than cutting it off.
		const label = nav.createEl('time', {
			cls: 'tavern-daily-date-label',
			attr: { datetime: this.day },
		});
		const long = label.createSpan({
			cls: 'tavern-daily-date-long',
			text: dailyDateLabel(this.day),
		});
		label.createSpan({ cls: 'tavern-daily-date-short', text: dailyDateShortLabel(this.day) });
		label.createSpan({ cls: 'tavern-daily-date-compact', text: dailyDateCompactLabel(this.day) });
		// The name is the long date, even when the short one shows; the tooltip shows the ISO date.
		this.options.labelControl(label, [long]);
		setTooltip(label, this.day);
		const onToday = this.day === this.controller.today();
		// Today keeps one slot on every day; on today it is the current date and does nothing.
		const today = focusable(
			nav.createEl('button', { cls: 'tavern-daily-today', text: 'Today' }),
			'daily:today',
		);
		if (onToday) {
			today.addClass('is-today');
			today.setAttribute('aria-current', 'date');
			// Still focusable, so keyboard focus stays on it after jumping to today.
			today.setAttribute('aria-disabled', 'true');
		}
		this.todayButton = today;
		if (!onToday) {
			this.moveButton = focusable(
				this.actions.createEl('button', {
					cls: 'tavern-daily-move-unresolved',
					text: 'Move unresolved to today',
					// Named by its visible text, with no echo tooltip.
					attr: { [FOCUS_HOME]: 'daily:today' },
				}),
				'daily:move',
			);
			this.registerDomEvent(
				this.moveButton,
				'click',
				() =>
					void this.mutate(() => this.controller.moveUnresolvedToToday(this.day), [], this.actions),
			);
		}
		this.updateMoveButton();
		restoreFocus(this.header, focus, this.rowFocusIdentity);
		restoreFocus(this.panel, actionFocus, this.rowFocusIdentity);
		this.registerDomEvent(previous, 'click', () => void this.selectDay(shiftDay(this.day, -1)));
		this.registerDomEvent(next, 'click', () => void this.selectDay(shiftDay(this.day, 1)));
		this.registerDomEvent(today, 'click', () => {
			if (this.day !== this.controller.today()) {
				void this.selectDay(this.controller.today());
			}
		});
	}

	private async selectDay(day: string): Promise<void> {
		try {
			await this.options.finishEditing();
			await this.taskMutationQueue;
		} catch {
			return;
		}
		if (!this.active) {
			return;
		}
		this.day = day;
		this.note = null;
		this.notePath = '';
		this.publishState();
		this.renderHeader();
		this.itemsEl.empty();
		this.captureRow?.style.setProperty('display', 'none');
		this.renderedLayout = '';
		await this.refresh();
	}

	private renderContent(): void {
		if (!this.active) {
			return;
		}
		if (this.options.isEditing()) {
			for (const task of this.note?.tasks ?? []) {
				this.updateTaskChecked(task);
			}
			return;
		}
		let hiddenNotesLevel: number | undefined = undefined;
		const items = this.note?.items.filter((item) => {
			if (item.type === 'heading') {
				if (hiddenNotesLevel !== undefined && item.level <= hiddenNotesLevel) {
					hiddenNotesLevel = undefined;
				}
				if (item.text.trim().toLowerCase() === 'notes') {
					hiddenNotesLevel ??= item.level;
				}
			}
			return hiddenNotesLevel === undefined;
		});
		const layout = JSON.stringify({
			query: this.query,
			items: items?.map((item) => {
				if (item.type === 'task') {
					return { ...item, task: { ...item.task, checked: false } };
				}
				return item;
			}),
		});
		if (layout === this.renderedLayout) {
			this.options.refreshLinks(this.itemsEl, this.notePath);
			for (const task of this.note?.tasks ?? []) {
				this.updateTaskChecked(task);
			}
			this.updateHeadingCounts(items ?? []);
			return;
		}
		this.renderedLayout = layout;
		const focus = captureFocus(this.content, this.rowFocusIdentity);
		this.renderContentItems(items);
		restoreFocus(this.content, focus, this.rowFocusIdentity);
		revealFocus(this.content, this.content);
		// An open task menu keeps its row marked through the rebuild.
		this.contextTarget.reapply();
		this.options.onRendered();
	}

	private renderContentItems(items: DailyNote['items'] | undefined): void {
		this.taskRows.clear();
		this.headingChips.clear();
		this.renderedTaskReferences.clear();
		this.removeChild(this.contentEvents);
		this.contentEvents = this.addChild(new Component());
		this.itemsEl.empty();
		// A day without a note has nothing to filter.
		this.filterInput.disabled = !this.note;
		// A Create log failure no longer applies once the day's note exists, however it was made.
		if (this.note && this.errorIsCreate) {
			this.errorEl?.remove();
			this.errorIsCreate = false;
		}
		if (!this.note) {
			this.captureRow?.style.setProperty('display', 'none');
			const empty = this.itemsEl.createDiv('tavern-daily-empty-state');
			empty.createEl('p', { cls: 'tavern-daily-empty', text: dailyEmptyLabel(this.day) });
			empty.createEl('p', {
				cls: 'tavern-daily-empty-hint',
				text: 'Create it from your daily template.',
			});
			const create = focusable(
				empty.createEl('button', {
					cls: 'mod-cta tavern-daily-create',
					text: 'Create log',
					attr: { [FOCUS_HOME]: 'daily:add' },
				}),
				'daily:create',
			);
			this.contentEvents.registerDomEvent(
				create,
				'click',
				() => void this.mutate(() => this.controller.create(this.day), [], this.actions),
			);
			return;
		}
		const visible = new Set(filterTasks(this.note.tasks, this.query).map((task) => task.id));
		// A filter that hides every task says so, instead of leaving bare headings.
		if (visible.size === 0 && Option.isSome(activeFilter(this.query))) {
			this.renderNoMatch();
			this.renderAddTask();
			return;
		}
		const firstSection = items!
			.filter((item) => item.type === 'heading')
			.find((item) => item.level === 2);
		const counts = headingTaskCounts(items!);
		for (const item of items!) {
			if (item.type === 'heading') {
				const heading = this.itemsEl.createEl(`h${item.level}` as 'h2', {
					cls: `tavern-daily-heading is-level-${item.level}`,
				});
				const headingText = heading.createSpan('tavern-daily-heading-text');
				if (item.text.includes('[[')) {
					this.options.renderText(headingText, item.text, this.notePath);
				} else {
					headingText.setText(item.text);
				}
				// Plan-level headings show how much of their work is done.
				const count = counts.get(item.lineIndex);
				if (item.level === PLAN_LEVEL && count && count.total > 0) {
					const labels = headingCountLabels(count);
					const chip = heading.createSpan('tavern-daily-heading-count');
					this.headingChips.set(item.lineIndex, {
						shown: chip.createSpan({ text: labels.shown, attr: { 'aria-hidden': 'true' } }),
						spoken: chip.createSpan({ cls: 'tavern-visually-hidden', text: labels.spoken }),
					});
				}
			} else if (item.type === 'task') {
				if (visible.has(item.task.id)) {
					this.renderTask(item.task);
				}
			} else if (item.raw.trim() && (!firstSection || item.lineIndex > firstSection.lineIndex)) {
				const line = this.itemsEl.createDiv({ cls: 'tavern-daily-text' });
				if (item.raw.includes('[[')) {
					this.options.renderText(line, item.raw, this.notePath);
				} else {
					line.setText(item.raw);
				}
			}
		}
		this.renderAddTask();
	}

	private renderNoMatch(): void {
		const empty = this.itemsEl.createDiv('tavern-filter-empty');
		empty.createEl('p', { cls: 'tavern-filter-empty-text', text: filterNoMatchLabel(this.query) });
		const clear = focusable(
			empty.createEl('button', { cls: 'tavern-filter-clear', text: 'Clear filter' }),
			'daily:clear-filter',
		);
		this.contentEvents.registerDomEvent(clear, 'click', () => {
			this.filterInput.value = '';
			this.query = '';
			this.publishState();
			this.filterInput.focus();
			this.renderContent();
		});
	}

	private renderAddTask(): void {
		if (this.captureRow) {
			this.captureRow.style.removeProperty('display');
			return;
		}
		const row = this.content.createDiv('tavern-daily-add-task');
		this.captureRow = row;
		const input = focusable(
			row.createEl('input', {
				cls: 'tavern-add-task-input',
				attr: { placeholder: 'Add a task…' },
			}),
			'daily:add',
		);
		this.options.labelControl(input, ['Add a task']);
		this.options.bindCapture(row, input, async (plan) => {
			try {
				const { day } = this;
				const mapping = await this.controller.addTaskPlan(day, plan);
				this.remapTaskReferences(day, mapping);
			} catch (error) {
				if (this.active) {
					this.showError(error);
					this.notifyFailure('add the task', error, `${TASK_WRITE_NEXT_STEP} Your text is kept.`);
				}
				throw error;
			}
		});
	}

	private renderTask(task: DailyTask): void {
		const row = this.itemsEl.createDiv('tavern-daily-task tavern-project-task');
		const reference = { day: this.day, id: task.id };
		this.renderedTaskReferences.add(reference);
		this.rowTexts.set(row, JSON.stringify(['daily', this.day, task.text]));
		row.setAttribute(FOCUS_HOME, 'daily:add');
		this.contentEvents.registerDomEvent(row, 'contextmenu', (event) => {
			void this.showTaskContextMenu(event, reference);
		});
		const depth = taskNestingDepth(task.indent);
		row.style.setProperty('--tavern-task-depth', String(depth));
		if (depth > 0) {
			row.addClass('is-nested');
		}
		if (task.checked) {
			row.addClass('is-done');
		}
		const handle = focusable(
			row.createEl('button', { cls: 'tavern-task-drag-handle', attr: { tabindex: '-1' } }),
			'drag',
		);
		handle.draggable = true;
		setIcon(handle, 'grip-vertical');
		this.contentEvents.registerDomEvent(handle, 'click', (event) => event.stopPropagation());
		this.contentEvents.registerDomEvent(handle, 'dragstart', (event) => {
			event.stopPropagation();
			this.draggedTask = reference;
			this.draggedTaskPayload = JSON.stringify({ day: reference.day, taskId: reference.id });
			event.dataTransfer?.setData(DAILY_TASK_MIME, this.draggedTaskPayload);
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = 'move';
			}
			startRowDrag(row, event);
		});
		this.contentEvents.registerDomEvent(handle, 'dragend', () => endRowDrag(row));
		const checkbox = focusable(row.createEl('input', { type: 'checkbox' }), 'check');
		checkbox.checked = task.checked;
		this.contentEvents.registerDomEvent(checkbox, 'change', () => {
			const { checked } = checkbox;
			const target = { ...reference };
			void this.mutate(async () => {
				const mapping = await this.controller.setTaskChecked(target.day, target.id, checked);
				this.remapTaskReferences(target.day, mapping);
			}, [target]);
		});
		const text = row.createSpan('tavern-project-task-text');
		const label = this.options.renderTaskText(text, task.text, {
			depth,
			sourcePath: this.notePath,
			onSave: async (plan) => {
				try {
					const { day } = reference;
					const mapping = await this.controller.editTaskPlan(day, reference.id, plan);
					this.remapTaskReferences(day, mapping);
				} catch (error) {
					if (this.active) {
						this.showError(error);
						this.notifyFailure(
							'edit the task',
							error,
							`${TASK_WRITE_NEXT_STEP} Your text is kept.`,
						);
					}
					throw error;
				}
			},
		});
		this.renderLinkedOrigin(row, task);
		this.options.labelControl(handle, ['Drag', label]);
		this.taskRows.set(task.id, { row, checkbox, label });
		this.labelCheckbox(checkbox, label, task.checked);
		this.registerDrop(row, reference);
	}

	/** A linked copy names its project at the end of the row; it shows the link and does nothing. */
	private renderLinkedOrigin(row: HTMLElement, task: DailyTask): void {
		Option.map(
			this.controller.linkedOrigin?.(this.notePath, task.id) ?? Option.none<string>(),
			(path) => {
				const title = this.options.projectTitle(path);
				row.addClass('is-linked');
				const marker = row.createSpan('tavern-daily-task-origin');
				setIcon(marker.createSpan('tavern-daily-task-origin-icon'), 'link');
				marker.createSpan({ cls: 'tavern-daily-task-origin-name', text: title });
				setTooltip(marker, `Linked to ${title}`);
			},
		);
	}

	private labelCheckbox(checkbox: HTMLElement, label: HTMLElement, checked: boolean): void {
		this.options.labelControl(checkbox, ['Mark', label, checked ? 'incomplete' : 'complete']);
	}

	private async showTaskContextMenu(
		event: MouseEvent,
		reference: { day: string; id: string },
	): Promise<void> {
		event.preventDefault();
		event.stopPropagation();
		const row = event.currentTarget as HTMLElement | null;
		const target = { ...reference };
		this.contextMenuTask = target;
		let snapshot: DailyLogSnapshot | undefined = undefined;
		try {
			await this.options.finishEditing();
			await this.taskMutationQueue;
			await this.controller.whenIdle?.();
			snapshot = await this.controller.read(target.day);
		} catch (error) {
			if (this.active) {
				this.showError(error);
				this.notifyFailure(
					'read Captain’s Log',
					error,
					'Check the daily log folder in settings, then open the menu again.',
				);
			}
			return;
		}
		if (!this.active || this.day !== target.day || this.contextMenuTask !== target || !target.id) {
			return;
		}
		const current = snapshot.note?.tasks.find((candidate) => candidate.id === target.id);
		if (!snapshot.note || !current) {
			return;
		}
		const hasChildren = taskHasChildren(snapshot.note.markdown, current.lineIndex);
		const menu = new Menu();
		const projectPath = this.options.backlogProjectPath();
		menu.addItem((item) => {
			item
				.setTitle(
					Option.match(Option.fromNullable(projectPath).pipe(Option.filter(Boolean)), {
						onNone: () => 'To Backlog (open a project first)',
						onSome: () => 'To Backlog',
					}),
				)
				.setIcon('inbox')
				.setDisabled(!projectPath)
				.onClick(
					() =>
						void this.mutate(async () => {
							if (!projectPath || this.options.backlogProjectPath() !== projectPath) {
								throw new Error('Select the project and reopen the task menu to use To Backlog.');
							}
							if (this.day !== target.day) {
								throw new Error('The selected day changed. Reopen the task menu.');
							}
							if (target.id) {
								const mapping = await this.controller.returnTaskToBacklog(
									target.day,
									target.id,
									projectPath,
								);
								this.remapTaskReferences(target.day, mapping);
							}
						}, [target]),
				);
		});
		addTaskDeleteItems(menu, hasChildren, (mode) =>
			this.mutate(async () => {
				if (target.id) {
					const mapping = await this.controller.deleteTask(target.day, target.id, mode);
					this.remapTaskReferences(target.day, mapping);
				}
			}, [target]),
		);
		// The row may have been rebuilt while the menu waited for pending writes.
		this.contextTarget.mark(menu, row);
		this.contextTarget.reapply();
		menu.showAtMouseEvent(event);
	}

	private remapTaskReferences(day: string, mapping: Map<string, string> | void): void {
		if (!this.taskReferencesSubscribed) {
			this.applyTaskReferences(day, mapping);
		}
	}

	private applyTaskReferences(day: string, mapping: Map<string, string> | void): void {
		const targets = new Set([...this.pendingTaskReferences, ...this.renderedTaskReferences]);
		if (this.contextMenuTask) {
			targets.add(this.contextMenuTask);
		}
		if (this.draggedTask) {
			targets.add(this.draggedTask);
		}
		for (const target of targets) {
			if (target.day === day) {
				target.id = mapping?.get(target.id) ?? target.id;
			}
		}
		if (day === this.day && mapping) {
			const rows = [...this.taskRows];
			this.taskRows.clear();
			for (const [id, row] of rows) {
				const currentId = mapping.get(id) ?? id;
				if (currentId) {
					this.taskRows.set(currentId, row);
				}
			}
		}
	}

	/** Checking a task changes only the done counts, which update without a rebuild. */
	private updateHeadingCounts(items: DailyNote['items']): void {
		for (const [line, count] of headingTaskCounts(items)) {
			const chip = this.headingChips.get(line);
			if (chip) {
				const labels = headingCountLabels(count);
				chip.shown.setText(labels.shown);
				chip.spoken.setText(labels.spoken);
			}
		}
	}

	private updateTaskChecked(task: DailyTask): void {
		const rendered = this.taskRows.get(task.id);
		if (!rendered) {
			return;
		}
		rendered.checkbox.checked = task.checked;
		this.labelCheckbox(rendered.checkbox, rendered.label, task.checked);
		if (task.checked) {
			rendered.row.addClass('is-done');
		} else {
			rendered.row.removeClass('is-done');
		}
	}

	private registerDrop(
		element: HTMLElement,
		task?: DailyTaskReference,
		events: Component = this.contentEvents,
	): void {
		events.registerDomEvent(element, 'dragover', (event) => {
			if (!this.acceptsDrop(event)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			if (event.dataTransfer) {
				event.dataTransfer.dropEffect = event.dataTransfer.types.includes(DAILY_TASK_MIME)
					? 'move'
					: 'copy';
			}
			element.addClass('is-drop-target');
			if (task?.id) {
				this.clearPlacement(element);
				this.dropLineRow = showTaskDropLine(
					element,
					taskDropPlacement(element, event, DAILY_INDENT),
				);
			}
		});
		events.registerDomEvent(element, 'dragleave', () => this.clearDrop(element));
		events.registerDomEvent(element, 'drop', (event) => {
			event.preventDefault();
			event.stopPropagation();
			this.clearDrop(element);
			const target = task?.id
				? { task, placement: taskDropPlacement(element, event, DAILY_INDENT) }
				: undefined;
			void this.drop(event, target);
		});
	}

	private acceptsDrop(event: DragEvent): boolean {
		return Array.from(event.dataTransfer?.types ?? []).some((type) =>
			[DAILY_TASK_MIME, DAILY_SOURCE_MIME].includes(type),
		);
	}

	private clearPlacement(element: HTMLElement): void {
		clearTaskDropLine(element);
		if (this.dropLineRow) {
			clearTaskDropLine(this.dropLineRow);
		}
		this.dropLineRow = undefined;
	}

	private clearDrop(element: HTMLElement): void {
		element.removeClass('is-drop-target');
		this.clearPlacement(element);
	}

	private async drop(event: DragEvent, target?: DailyDropTarget): Promise<void> {
		const raw = event.dataTransfer?.getData(DAILY_TASK_MIME);
		if (raw) {
			try {
				const payload: unknown = JSON.parse(raw);
				if (
					!payload ||
					typeof payload !== 'object' ||
					!('day' in payload) ||
					!('taskId' in payload) ||
					payload.day !== this.day ||
					typeof payload.taskId !== 'string' ||
					!target
				) {
					return;
				}
				const source = {
					...(raw === this.draggedTaskPayload && this.draggedTask
						? this.draggedTask
						: { day: this.day, id: payload.taskId }),
				};
				const destination = { ...target.task };
				await this.mutate(async () => {
					if (!source.id || !destination.id) {
						throw new Error('The dragged task or destination was removed.');
					}
					const mapping = await this.controller.moveTask(source.day, source.id, {
						taskId: destination.id,
						placement: target.placement,
					});
					this.remapTaskReferences(source.day, mapping);
				}, [source, destination]);
			} catch (error) {
				this.showError(error);
			}
			return;
		}
		const source = this.options.projectTaskFromDrop(event);
		if (source) {
			const { day } = this;
			await this.mutate(
				async () => {
					if (target && !target.task.id) {
						throw new Error('The drop destination was removed.');
					}
					await this.controller.copyProjectTask(
						day,
						source,
						target ? { taskId: target.task.id, placement: target.placement } : undefined,
					);
					this.options.landInLog(source.text);
				},
				target ? [target.task] : [],
			);
		}
	}

	private mutate(
		action: () => Promise<void>,
		references: DailyTaskReference[] = [],
		errorHost: HTMLElement = this.content,
	): Promise<void> {
		for (const reference of references) {
			this.pendingTaskReferences.add(reference);
		}
		const previous = this.taskMutationQueue;
		const mutation = (async () => {
			await previous;
			try {
				await this.options.finishEditing();
				await this.controller.whenIdle?.();
				if (!this.active) {
					return;
				}
				await action();
				if (!this.active) {
					return;
				}
				this.errorEl?.remove();
				await this.options.onChanged();
				if (this.active) {
					await this.refresh();
				}
			} catch (error) {
				if (this.active) {
					this.showError(error, errorHost);
					// A header action's failure already reads beside that action; others also get a notice.
					if (errorHost !== this.actions) {
						this.notifyFailure('update Captain’s Log', error, TASK_WRITE_NEXT_STEP);
					}
				}
			} finally {
				for (const reference of references) {
					this.pendingTaskReferences.delete(reference);
				}
			}
		})();
		this.taskMutationQueue = mutation;
		return mutation;
	}

	private showError(error: unknown, host: HTMLElement = this.content): void {
		this.renderedLayout = '';
		this.errorEl?.remove();
		// Only Create log reports into the header actions while the day has no note.
		this.errorIsCreate = host === this.actions && !this.note;
		// A Create log failure reads like a notice: what failed, why, and what to do next.
		const text = Match.value(this.errorIsCreate).pipe(
			Match.when(true, () =>
				noteFailureNotice(this.options.appName())(
					'create the log',
					Option.some(errorMessage(error)),
					CREATE_LOG_NEXT_STEP,
				),
			),
			Match.orElse(() => errorMessage(error)),
		);
		this.errorEl = host.createDiv({ cls: 'tavern-daily-error', text });
	}

	private notifyFailure(failed: string, error: unknown, nextStep: string): void {
		new Notice(
			noteFailureNotice(this.options.appName())(failed, Option.some(errorMessage(error)), nextStep),
		);
	}
}

export default DailyLogPane;
