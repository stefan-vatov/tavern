import { Match } from 'effect';

/** A collapsed section's chevron points right: the down chevron turned a quarter back. */
const COLLAPSED_ANGLE = '-90deg';
const EXPANDED_ANGLE = '0deg';

/** How long a pointer toggle turns a chevron, in milliseconds. */
const CHEVRON_TURN_MS = 150;

/** The angles a chevron turns between when its section becomes `expanded`: from, then to. */
const chevronTurn = (expanded: boolean): readonly [string, string] =>
	Match.value(expanded).pipe(
		Match.when(true, () => [COLLAPSED_ANGLE, EXPANDED_ANGLE] as const),
		Match.when(false, () => [EXPANDED_ANGLE, COLLAPSED_ANGLE] as const),
		Match.exhaustive,
	);

export { CHEVRON_TURN_MS, chevronTurn };
