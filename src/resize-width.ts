import { Match, Option } from 'effect';

/** Which way a pane grows: a left pane with the pointer, a right pane against it. */
type ResizeDirection = 'with-pointer' | 'against-pointer';

type ResizeDrag = {
	readonly direction: ResizeDirection;
	readonly max: number;
	readonly min: number;
	readonly pointerTravel: number;
	readonly startWidth: number;
};

/** How far the pane grows for the pointer's travel. */
const growth = (direction: ResizeDirection, pointerTravel: number): number =>
	Match.value(direction).pipe(
		Match.when('with-pointer', () => pointerTravel),
		Match.when('against-pointer', () => -pointerTravel),
		Match.exhaustive,
	);

/**
 * The width a dragged divider gives its pane: the start width moved by the pointer's travel in the
 * pane's direction, kept between `min` and `max`. When the room is smaller than `min`, `min` wins;
 * an unknown maximum (no layout to measure) does not limit the width.
 */
const resizedWidth = ({ direction, max, min, pointerTravel, startWidth }: ResizeDrag): number => {
	const limit = Math.max(
		min,
		Option.liftPredicate(max, (measured) => !Number.isNaN(measured)).pipe(
			Option.getOrElse(() => Number.POSITIVE_INFINITY),
		),
	);
	return Math.min(limit, Math.max(min, startWidth + growth(direction, pointerTravel)));
};

export { resizedWidth, type ResizeDirection };
