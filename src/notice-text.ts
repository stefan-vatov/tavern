import { Option } from 'effect';

/** The message of a thrown or failed value, without the "Error:" prefix `String()` adds. */
const errorMessage = (error: unknown): string => {
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
};

const SENTENCE_END = /[.!?…]$/u;

/** Text ending in a full stop, unless it already ends a sentence. */
const sentence = (text: string): string =>
	Option.liftPredicate(text, (value) => SENTENCE_END.test(value)).pipe(
		Option.getOrElse(() => `${text}.`),
	);

/**
 * A failure notice from the app named `appName`: what it could not do, why when that is known, and what to do next, as in
 * "Tavern could not move the task. The note is read-only. Check that the note can be edited, then
 * try again."
 */
const failureNotice =
	(appName: string) =>
	(failed: string, reason: Option.Option<string>, nextStep: string): string =>
		[
			`${appName} could not ${failed}.`,
			...Option.toArray(
				reason.pipe(
					Option.map((text) => text.trim()),
					Option.filter((text) => text !== ''),
					Option.map(sentence),
				),
			),
			sentence(nextStep),
		].join(' ');

/** The next step after a failed write to a task's note. */
const TASK_WRITE_NEXT_STEP = 'Check that the note still exists and can be edited, then try again.';

export { errorMessage, failureNotice, TASK_WRITE_NEXT_STEP };
