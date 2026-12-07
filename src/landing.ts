import { Option } from 'effect';

/** How long a landing waits for its destination to render, in milliseconds. */
const LANDING_WINDOW_MS = 2000;
/** How long the landing highlight fades, in milliseconds; the stylesheet's animation matches it. */
const LANDED_MS = 700;
/** How long a failed write's tint fades on its row, in milliseconds, matching the stylesheet. */
const WRITE_FAILED_MS = 1200;
/** A landing drawn for the first time starts its fade from the beginning. */
const FROM_START = 0;

/**
 * How far into its fade a landing highlight should start when a render draws its destination:
 * from the start while the landing still waits to be drawn (until `until`), from where it had
 * reached once it was first drawn at `landedAt`, or not at all once its `duration` is over.
 */
const landingElapsed = (
	now: number,
	{
		duration,
		landedAt,
		until,
	}: { duration: number; landedAt: Option.Option<number>; until: number },
): Option.Option<number> =>
	Option.match(landedAt, {
		onNone: () => Option.liftPredicate(FROM_START, () => now <= until),
		onSome: (at) => Option.liftPredicate(now - at, (elapsed) => elapsed < duration),
	});

export { LANDED_MS, LANDING_WINDOW_MS, landingElapsed, WRITE_FAILED_MS };
