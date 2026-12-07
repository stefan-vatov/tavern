import {
	App,
	FuzzySuggestModal,
	Notice,
	PluginSettingTab,
	Setting,
	type TFile,
	type TextComponent,
} from 'obsidian';
import { Option } from 'effect';
import { DEFAULT_SETTINGS } from './settings-defaults';
import { errorMessage, failureNotice } from './notice-text';
import { normalizeTavernName, parseProjectFolders } from './settings-model';
import TavernPlugin from './main';

class TemplatePicker extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		placeholder: string,
		private readonly choose: (file: TFile) => Promise<void>,
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): TFile[] {
		return this.app.vault.getMarkdownFiles();
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		void this.choose(file);
	}
}

export class TavernSettingTab extends PluginSettingTab {
	plugin: TavernPlugin;
	private templateSave = Promise.resolve();
	private templateSelection = Symbol();

	constructor(app: App, plugin: TavernPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	// eslint-disable-next-line eslint/max-statements
	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('Tavern name')
			.setDesc('The name shown in the app window’s title, its tab and its notices.')
			.addText((text) =>
				text
					.setPlaceholder('Tavern')
					.setValue(this.plugin.settings.tavernName)
					.onChange(async (value) => {
						this.plugin.settings.tavernName = normalizeTavernName(value);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Daily log folder')
			.setDesc('Daily logs are stored here as YYYY/MM/YYYY-MM-DD.md.')
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.dailyLogFolder ?? '')
					.setValue(this.plugin.settings.dailyLogFolder ?? DEFAULT_SETTINGS.dailyLogFolder ?? '')
					.onChange(async (value) => {
						this.plugin.settings.dailyLogFolder = value.trim().replace(/^\/+|\/+$/g, '');
						await this.plugin.saveSettings();
					}),
			);

		let templateInput: TextComponent | undefined = undefined;
		const saveTemplate = (value: string) => {
			const selection = Symbol();
			this.templateSelection = selection;
			const previousSave = this.templateSave;
			this.templateSave = (async () => {
				await previousSave;
				const previous = this.plugin.settings.dailyLogTemplate ?? '';
				this.plugin.settings.dailyLogTemplate = value.trim();
				try {
					await this.plugin.saveSettings();
				} catch (error) {
					this.plugin.settings.dailyLogTemplate = previous;
					new Notice(
						failureNotice(this.plugin.settings.tavernName)(
							'save the daily log template',
							Option.some(errorMessage(error)),
							'Try again.',
						),
					);
				}
				if (this.templateSelection === selection) {
					templateInput?.setValue(this.plugin.settings.dailyLogTemplate);
				}
			})();
			return this.templateSave;
		};
		new Setting(containerEl)
			.setName('Daily log template')
			.setDesc(
				'Choose a Markdown template from this vault. Creating a log requires enabled Templater.',
			)
			.addText((text) => {
				templateInput = text;
				text
					.setPlaceholder('Templates/Daily log.md')
					.setValue(this.plugin.settings.dailyLogTemplate ?? '')
					.onChange(saveTemplate);
			})
			.addButton((button) =>
				button.setButtonText('Choose').onClick(() => {
					new TemplatePicker(this.app, 'Choose a daily log template', (file) =>
						saveTemplate(file.path),
					).open();
				}),
			);

		let projectTemplateInput: TextComponent | undefined = undefined;
		const saveProjectTemplate = async (value: string) => {
			const previous = this.plugin.settings.projectTemplate ?? '';
			this.plugin.settings.projectTemplate = value.trim();
			try {
				await this.plugin.saveSettings();
			} catch (error) {
				this.plugin.settings.projectTemplate = previous;
				new Notice(
					failureNotice(this.plugin.settings.tavernName)(
						'save the project template',
						Option.some(errorMessage(error)),
						'Try again.',
					),
				);
			}
			projectTemplateInput?.setValue(this.plugin.settings.projectTemplate);
		};
		new Setting(containerEl)
			.setName('New project template')
			.setDesc(
				'Templater template used by New project. It runs in the first project source folder and should ask for the name.',
			)
			.addText((text) => {
				projectTemplateInput = text;
				text
					.setPlaceholder('Templates/Project Template.md')
					.setValue(this.plugin.settings.projectTemplate ?? '')
					.onChange(saveProjectTemplate);
			})
			.addButton((button) =>
				button.setButtonText('Choose').onClick(() => {
					new TemplatePicker(this.app, 'Choose a project template', (file) =>
						saveProjectTemplate(file.path),
					).open();
				}),
			);

		new Setting(containerEl)
			.setName('Project source folders')
			.setDesc('Comma-separated vault folders Tavern scans for project notes, such as 04_Projects.')
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.projectFolders.join(', '))
					.setValue(this.plugin.settings.projectFolders.join(', '))
					.onChange(async (value) => {
						this.plugin.settings.projectFolders = parseProjectFolders(value);
						await this.plugin.saveSettings();
					}),
			);
	}
}

export { DEFAULT_SETTINGS };
