import { FuzzySuggestModal, type App } from 'obsidian';
import type { ProjectSummary } from './project-library';

/** Lists every project so an inbox task can be dispatched into one of them. */
class ProjectSuggestModal extends FuzzySuggestModal<ProjectSummary> {
	constructor(
		app: App,
		private readonly projects: ProjectSummary[],
		private readonly onChoose: (project: ProjectSummary) => void,
	) {
		super(app);
		this.setPlaceholder('Move to project…');
		this.emptyStateText = 'No matching project.';
	}

	getItems(): ProjectSummary[] {
		return this.projects;
	}

	getItemText(project: ProjectSummary): string {
		return project.title;
	}

	onChooseItem(project: ProjectSummary): void {
		this.onChoose(project);
	}
}

export default ProjectSuggestModal;
