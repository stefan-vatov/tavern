/* eslint-disable eslint/func-style, eslint/no-magic-numbers */
import { Effect, Option } from 'effect';
import { buildProjectLibrary, type ProjectSummary } from '../src/project-library';
import {
	projectMoveFolder,
	remapProjectTaskKeys,
	sidebarProjectSections,
} from '../src/project-move';

const projectMarkdown = (title: string): string => `---
tavern: project
---
# ${title}

## Next

- [ ] Plan ${title}
`;

const PROJECT_FOLDERS = ['04_Projects'];

function projectsAt(...paths: string[]): ProjectSummary[] {
	return Effect.runSync(
		buildProjectLibrary({
			files: paths.map((path) => ({
				markdown: projectMarkdown(path.split('/').at(-1) ?? ''),
				path,
			})),
			folders: PROJECT_FOLDERS,
		}),
	).projects;
}

const sectionSummary = (projects: ProjectSummary[], vaultFolders: string[]) =>
	sidebarProjectSections(projects, vaultFolders, PROJECT_FOLDERS).map((section) => ({
		folderPaths: section.folderPaths,
		projects: section.projects.map((project) => project.path),
		title: section.title,
	}));

describe('project move', () => {
	describe('sidebarProjectSections', () => {
		it('should record the folders behind each section label', () => {
			const projects = projectsAt(
				'04_Projects/01_Manage/Active/Pi.md',
				'04_Projects/01_Manage/Backlog/Blog.md',
			);

			expect(sectionSummary(projects, [])).toEqual([
				{
					folderPaths: ['04_Projects/01_Manage/Active'],
					projects: ['04_Projects/01_Manage/Active/Pi.md'],
					title: 'Active',
				},
				{
					folderPaths: ['04_Projects/01_Manage/Backlog'],
					projects: ['04_Projects/01_Manage/Backlog/Blog.md'],
					title: 'Backlog',
				},
			]);
		});

		it('should offer empty sibling folders as sections inside the project folders only', () => {
			const projects = projectsAt('04_Projects/01_Manage/Active/Pi.md');

			expect(
				sectionSummary(projects, [
					'04_Projects/01_Manage/Active',
					'04_Projects/01_Manage/03_Done',
					'04_Projects/02_Other',
					'04_Projects/01_Manage/Active/Assets',
					'Archive/Active',
				]),
			).toEqual([
				{
					folderPaths: ['04_Projects/01_Manage/Active'],
					projects: ['04_Projects/01_Manage/Active/Pi.md'],
					title: 'Active',
				},
				{ folderPaths: ['04_Projects/01_Manage/03_Done'], projects: [], title: 'Done' },
			]);
		});

		it('should not offer folders beside the configured project folder itself', () => {
			const projects = projectsAt('04_Projects/Pi.md');

			expect(sectionSummary(projects, ['04_Projects', 'Inbox', '04_Projects/Active'])).toEqual([
				{ folderPaths: ['04_Projects'], projects: ['04_Projects/Pi.md'], title: 'Projects' },
			]);
		});

		it('should merge same-named folders from different groups into one section', () => {
			const projects = projectsAt(
				'04_Projects/02_Work/Active/Zed.md',
				'04_Projects/01_Home/Active/Ant.md',
			);

			expect(sectionSummary(projects, [])).toEqual([
				{
					folderPaths: ['04_Projects/01_Home/Active', '04_Projects/02_Work/Active'],
					projects: ['04_Projects/01_Home/Active/Ant.md', '04_Projects/02_Work/Active/Zed.md'],
					title: 'Active',
				},
			]);
		});

		it('should return no sections without projects', () => {
			expect(sidebarProjectSections([], ['04_Projects/Active'], PROJECT_FOLDERS)).toEqual([]);
		});
	});

	describe('projectMoveFolder', () => {
		it('should not move a project already in one of the section folders', () => {
			expect(
				projectMoveFolder('04_Projects/01_Home/Active/Pi.md', [
					'04_Projects/02_Work/Active',
					'04_Projects/01_Home/Active',
				]),
			).toEqual(Option.none());
		});

		it('should prefer the section folder beside the project current folder', () => {
			expect(
				projectMoveFolder('04_Projects/02_Work/Backlog/Pi.md', [
					'04_Projects/01_Home/Done',
					'04_Projects/02_Work/Done',
				]),
			).toEqual(Option.some('04_Projects/02_Work/Done'));
		});

		it('should fall back to the first section folder', () => {
			expect(
				projectMoveFolder('04_Projects/02_Work/Backlog/Pi.md', [
					'04_Projects/01_Home/Done',
					'04_Projects/03_Play/Done',
				]),
			).toEqual(Option.some('04_Projects/01_Home/Done'));
		});

		it('should not move into a section without folders', () => {
			expect(projectMoveFolder('04_Projects/Active/Pi.md', [])).toEqual(Option.none());
		});
	});

	describe('remapProjectTaskKeys', () => {
		it('should repoint only keys belonging to the moved note', () => {
			expect(
				remapProjectTaskKeys(
					[
						'04_Projects/Active/Pi.md::next:0:Plan',
						'04_Projects/Active/Pi.md::block:abc',
						'04_Projects/Active/Pi.md.bak::next:0:Plan',
						'04_Projects/Active/Pip.md::next:0:Plan',
					],
					'04_Projects/Active/Pi.md',
					'04_Projects/Done/Pi.md',
				),
			).toEqual([
				'04_Projects/Done/Pi.md::next:0:Plan',
				'04_Projects/Done/Pi.md::block:abc',
				'04_Projects/Active/Pi.md.bak::next:0:Plan',
				'04_Projects/Active/Pip.md::next:0:Plan',
			]);
		});
	});
});
