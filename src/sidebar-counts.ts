const NONE = 0;

/** One count on a sidebar card; zero counts are drawn dimmer. */
type CardCount = { readonly text: string; readonly zero: boolean };

/** The Global queue card's counts: "0 queued · 33 open". */
const queueCardCounts = (queued: number, open: number): readonly CardCount[] => [
	{ text: `${queued} queued`, zero: queued === NONE },
	{ text: `${open} open`, zero: open === NONE },
];

/** The Inbox card's count: unsorted work asks to be sorted, and an empty inbox says so. */
const inboxCardCount = (open: number): CardCount => {
	if (open > NONE) {
		return { text: `${open} to sort`, zero: false };
	}
	return { text: 'Empty', zero: true };
};

export { type CardCount, inboxCardCount, queueCardCounts };
