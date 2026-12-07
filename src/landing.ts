import { Option } from 'effect';

/** How long a landing waits for its destination to render, in milliseconds. */
const LANDING_WINDOW_MS = 2000;
/** How long the landing highlight fades, in milliseconds; the stylesheet's animation matches it. */
const LANDED_MS = 700;
/** A landing drawn for the first time starts its fade from the beginning. */
const FROM_START = 0;

/**
 * How far into its fade a landing highlight should start when a render draws its destination:
 * from the start while the landing still waits to be drawn (until `until`), from where it had
 * reached once it was first drawn at `landedAt`, or not at all once it is over.
 */
const landingElapsed = (
	now: number,
	until: number,
	landedAt: Option.Option<number>,
): Option.Option<number> =>
	Option.match(landedAt, {
		onNone: () => Option.liftPredicate(FROM_START, () => now <= until),
		onSome: (at) => Option.liftPredicate(now - at, (elapsed) => elapsed < LANDED_MS),
	});

export { LANDING_WINDOW_MS, landingElapsed };
