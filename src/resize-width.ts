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

/** How far one arrow key press moves a divider, in pixels. */
const KEY_STEP = 16;

/**
 * The pointer travel an arrow key stands for on a vertical divider: Left and Right move it one step
 * that way; other keys do not move it.
 */
const keyTravel = (key: string): Option.Option<number> =>
	Match.value(key).pipe(
		Match.when('ArrowLeft', () => Option.some(-KEY_STEP)),
		Match.when('ArrowRight', () => Option.some(KEY_STEP)),
		Match.orElse(() => Option.none()),
	);

const NO_WIDTH = 0;

/** A stored pane width, when it is usable: a finite, positive number of pixels. */
const savedWidth = (value: unknown): Option.Option<number> =>
	Option.liftPredicate(
		value,
		(width): width is number =>
			typeof width === 'number' && Number.isFinite(width) && width > NO_WIDTH,
	);

export { keyTravel, resizedWidth, savedWidth, type ResizeDirection };
