import { Option } from 'effect';
import type { Menu, MenuItem } from 'obsidian';
import type { TaskDeleteMode } from './task-edit';

/** Obsidian's menu items take a warning style at runtime; the bundled typings predate it. */
type WarningMenuItem = MenuItem & { setWarning?: (warning: boolean) => MenuItem };

const warn = (item: MenuItem): MenuItem => {
	(item as WarningMenuItem).setWarning?.(true);
	return item;
};

/** Destructive task actions come last, set apart by a separator and the warning style. */
const addTaskDeleteItems = (
	menu: Menu,
	hasChildren: boolean,
	onDelete: (mode: TaskDeleteMode) => Promise<void>,
): void => {
	menu.addSeparator();
	menu.addItem((item) => {
		warn(item)
			.setTitle('Delete item')
			.setIcon('trash-2')
			.onClick(() => void onDelete('task'));
	});
	if (hasChildren) {
		menu.addItem((item) => {
			warn(item)
				.setTitle('Delete tree')
				.setIcon('list-x')
				.onClick(() => void onDelete('tree'));
		});
	}
};

const CONTEXT_TARGET = 'is-context-target';
const FIRST = 0;
const NO_MENUS = 0;
const ONE_MENU = 1;

/**
 * Marks the row a context menu acts on until the menu closes. A rebuild while the menu is open
 * replaces the row, so the pane calls `reapply` after rebuilding to mark the row that now shows
 * the same task.
 */
class ContextTarget {
	private identity: Option.Option<string> = Option.none();
	private openMenus = NO_MENUS;

	constructor(
		private readonly root: HTMLElement,
		private readonly rows: (root: HTMLElement) => readonly HTMLElement[],
		private readonly identify: (row: HTMLElement) => Option.Option<string>,
	) {}

	mark(menu: Menu, row: HTMLElement | null): void {
		const identity = Option.flatMap(Option.fromNullable(row), this.identify);
		this.identity = identity;
		row?.addClass(CONTEXT_TARGET);
		this.openMenus += ONE_MENU;
		menu.onHide(() => {
			this.openMenus -= ONE_MENU;
			// A menu opened on another row in the meantime keeps its own mark.
			let newer = this.identity;
			if (newer === identity) {
				newer = Option.none();
				this.identity = newer;
			}
			const kept = this.matching(newer);
			for (const marked of [
				...Option.toArray(Option.fromNullable(row)),
				...this.matching(identity),
			]) {
				if (!kept.includes(marked)) {
					marked.removeClass(CONTEXT_TARGET);
				}
			}
		});
	}

	/** Whether a task menu is open, so row shortcuts leave its task alone. */
	isOpen(): boolean {
		return this.openMenus > NO_MENUS;
	}

	reapply(): void {
		this.matching(this.identity).at(FIRST)?.addClass(CONTEXT_TARGET);
	}

	private matching(identity: Option.Option<string>): HTMLElement[] {
		return Option.match(identity, {
			onNone: () => [],
			onSome: (id) => this.rows(this.root).filter((row) => Option.contains(this.identify(row), id)),
		});
	}
}

export { addTaskDeleteItems, ContextTarget };
