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

/**
 * File-system error codes a write to a note can fail with, and the plain reason each gives. The
 * raw error names the code and the note's absolute path, as in "EACCES: permission denied, open
 * '/vault/Fleet.md'".
 */
const NOTE_WRITE_REASONS: readonly { readonly code: RegExp; readonly reason: string }[] = [
	{ code: /\b(?:EACCES|EPERM)\b/u, reason: 'The note is read-only' },
	{ code: /\bEROFS\b/u, reason: 'The vault is on a read-only drive' },
	{ code: /\bENOENT\b/u, reason: 'The note or its folder no longer exists' },
];

/** A reason as a person reads it: a raw file-system error becomes its plain reason. */
const plainReason = (reason: string): string =>
	Option.fromNullable(NOTE_WRITE_REASONS.find(({ code }) => code.test(reason))).pipe(
		Option.match({
			onNone: () => reason,
			onSome: (known) => known.reason,
		}),
	);

/** A failure notice for a change to a note, giving a raw file-system error as its plain reason. */
const noteFailureNotice =
	(appName: string) =>
	(failed: string, reason: Option.Option<string>, nextStep: string): string =>
		failureNotice(appName)(failed, Option.map(reason, plainReason), nextStep);

/** The longest task text a notice quotes in full. */
const SUBJECT_MAX = 60;
/** A cut-short subject keeps one character fewer, leaving room for the ellipsis. */
const SUBJECT_KEEP = 59;
const TEXT_START = 0;

/**
 * How a notice names a task: its text in quotes, cut short with an ellipsis when long, or "the
 * task" when the text is unknown.
 */
const taskSubject = (text: Option.Option<string>): string =>
	text.pipe(
		Option.map((value) => value.trim()),
		Option.filter((value) => value !== ''),
		Option.match({
			onNone: () => 'the task',
			onSome: (value) =>
				Option.liftPredicate(value, (short) => short.length <= SUBJECT_MAX).pipe(
					Option.getOrElse(() => `${value.slice(TEXT_START, SUBJECT_KEEP).trimEnd()}…`),
					(quoted) => `“${quoted}”`,
				),
		}),
	);

/** The next step after a failed write to a task's note. */
const TASK_WRITE_NEXT_STEP = 'Check that the note still exists and can be edited, then try again.';

export { errorMessage, failureNotice, noteFailureNotice, TASK_WRITE_NEXT_STEP, taskSubject };
