import type { DailyTaskLink } from './daily-log-service';

interface TavernSettings {
	availableTasksCollapsed?: boolean;
	boardTaskKeys: string[];
	dailyLogFolder?: string;
	dailyLogTemplate?: string;
	dailyTaskLinks?: DailyTaskLink[];
	/** The Captain's Log width the user last set with its divider, in pixels. */
	logWidth?: number;
	projectFolders: string[];
	projectTemplate?: string;
	sidebarCollapsedSections?: string[];
	/** The sidebar width the user last set with its divider, in pixels. */
	sidebarWidth?: number;
	tavernName: string;
}

const DEFAULT_SETTINGS: TavernSettings = {
	availableTasksCollapsed: false,
	boardTaskKeys: [],
	dailyLogFolder: '02_Daily_Log/Daily_Log',
	dailyLogTemplate: '',
	dailyTaskLinks: [],
	projectFolders: ['04_Projects'],
	projectTemplate: '',
	sidebarCollapsedSections: [],
	tavernName: 'Tavern',
};

export { DEFAULT_SETTINGS };
export type { TavernSettings };
