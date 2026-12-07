import { Option } from 'effect';

/** How long the rows of a reorder swap glide into their new places, in milliseconds. */
const SWAP_MS = 160;
/** Offsets smaller than this are layout rounding, not a move worth showing. */
const MIN_OFFSET_PX = 1;

/** A row that moved on screen and how far it must start back to glide into place. */
type SwapGlide = { readonly key: string; readonly offset: number };

/**
 * Which rows a reorder visibly moved, given their viewport tops before and after the rebuild: each
 * starts translated by its old top minus its new one. Nothing glides when the moved row itself
 * came back to its old place, because scrolling already kept it under the pointer.
 */
const swapGlides = (
	moved: string,
	before: ReadonlyMap<string, number>,
	after: ReadonlyMap<string, number>,
): SwapGlide[] => {
	const offsetOf = (key: string): Option.Option<number> =>
		Option.all([Option.fromNullable(before.get(key)), Option.fromNullable(after.get(key))]).pipe(
			Option.map(([top, next]) => top - next),
			Option.filter((offset) => Math.abs(offset) >= MIN_OFFSET_PX),
		);
	return Option.match(offsetOf(moved), {
		onNone: () => [],
		onSome: () =>
			[...after.keys()].flatMap((key) =>
				Option.match(offsetOf(key), {
					onNone: () => [],
					onSome: (offset) => [{ key, offset }],
				}),
			),
	});
};

export { SWAP_MS, type SwapGlide, swapGlides };
