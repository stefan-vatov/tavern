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

/** Marks the row a context menu acts on until the menu closes. */
const markContextTarget = (menu: Menu, row: HTMLElement | null): void => {
	row?.addClass('is-context-target');
	menu.onHide(() => row?.removeClass('is-context-target'));
};

export { addTaskDeleteItems, markContextTarget };
