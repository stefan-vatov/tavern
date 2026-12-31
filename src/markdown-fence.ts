type MarkdownFence = { length: number; marker: string };
const FIRST_CHARACTER = 0;

/** Classifies a line and carries the opening fence until a matching closing line. */
const scanMarkdownFence = (
	line: string,
	open: MarkdownFence | undefined,
): { literal: boolean; open: MarkdownFence | undefined } => {
	const [, markers, info = ''] = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/) ?? [];
	if (open) {
		if (markers?.startsWith(open.marker) && markers.length >= open.length && !info.trim()) {
			return { literal: true, open: undefined };
		}
		return { literal: true, open };
	}
	if (markers && !(markers.startsWith('`') && info.includes('`'))) {
		return {
			literal: true,
			open: { length: markers.length, marker: markers.charAt(FIRST_CHARACTER) },
		};
	}
	return { literal: false, open: undefined };
};

export { scanMarkdownFence };
export type { MarkdownFence };
