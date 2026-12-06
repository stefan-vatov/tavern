const TAVERN_VIEW_TYPE = 'tavern-view';

const createTavernViewState = (selectedPath?: string) => {
	let boardPage = 'global';
	if (selectedPath) {
		boardPage = 'project';
	}
	return {
		active: true,
		state: { boardPage, selectedPath },
		type: TAVERN_VIEW_TYPE,
	};
};

type TavernBoardPage = 'global' | 'inbox' | 'project';

const BOARD_PAGES: readonly TavernBoardPage[] = ['global', 'inbox', 'project'];

/** Reads a saved board page, rejecting anything Tavern does not know. */
const parseBoardPage = (value: unknown): TavernBoardPage | undefined =>
	BOARD_PAGES.find((page) => page === value);

export { createTavernViewState, parseBoardPage, TAVERN_VIEW_TYPE };
export type { TavernBoardPage };
