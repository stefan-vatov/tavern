import { Match } from 'effect';

/** How long a completed row stays struck through before it leaves, at least, in milliseconds. */
const COMPLETE_HOLD_MS = 260;
const COLLAPSE_MS = 180;
const FADE_MS = 120;

type RowLeave = {
	readonly keyframes: Keyframe[];
	readonly options: KeyframeAnimationOptions;
};

/**
 * How a completed row leaves its list: it collapses to nothing while fading, so the rows below
 * close the gap in the same motion, or under reduced motion it only fades.
 */
const rowLeave = (height: number, reduced: boolean): RowLeave =>
	Match.value(reduced).pipe(
		Match.when(true, () => ({
			keyframes: [{ opacity: 1 }, { opacity: 0 }],
			options: { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' as const },
		})),
		Match.when(false, () => ({
			keyframes: [
				{ height: `${height}px`, minHeight: `${height}px`, opacity: 1 },
				{
					borderTopWidth: '0px',
					height: '0px',
					minHeight: '0px',
					opacity: 0,
					paddingBottom: '0px',
					paddingTop: '0px',
				},
			],
			options: {
				duration: COLLAPSE_MS,
				easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
				fill: 'forwards' as const,
			},
		})),
		Match.exhaustive,
	);

export { COMPLETE_HOLD_MS, rowLeave };
