/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import {
	errorMessage,
	failureNotice,
	noteFailureNotice,
	TASK_WRITE_NEXT_STEP,
	taskSubject,
} from '../src/notice-text';

describe('error message', () => {
	it('reads an error without its "Error:" prefix and anything else as text', () => {
		expect(errorMessage(new Error('The note is read-only'))).toBe('The note is read-only');
		expect(errorMessage('offline')).toBe('offline');
		expect(errorMessage({ toString: () => 'odd value' })).toBe('odd value');
	});
});

describe('failure notice', () => {
	it('says what failed, why, and what to do next, in sentences', () => {
		expect(
			failureNotice('Tavern')(
				'move the task',
				Option.some('The note is read-only'),
				TASK_WRITE_NEXT_STEP,
			),
		).toBe(
			'Tavern could not move the task. The note is read-only. Check that the note still exists and can be edited, then try again.',
		);
	});

	it('uses the app name it is given and keeps punctuation that already ends a sentence', () => {
		expect(
			failureNotice('Keep')('create a project', Option.some('Templater stopped!'), 'Try again'),
		).toBe('Keep could not create a project. Templater stopped! Try again.');
	});

	it('leaves out a missing or blank reason', () => {
		expect(failureNotice('Tavern')('load project notes', Option.none(), 'Refresh.')).toBe(
			'Tavern could not load project notes. Refresh.',
		);
		expect(failureNotice('Tavern')('load project notes', Option.some('  '), 'Refresh.')).toBe(
			'Tavern could not load project notes. Refresh.',
		);
	});
});

describe('note failure notice', () => {
	it.each([
		["EACCES: permission denied, open '/vault/04_Projects/Fleet.md'", 'The note is read-only.'],
		["EPERM: operation not permitted, rename '/vault/a.md'", 'The note is read-only.'],
		["EROFS: read-only file system, open '/mnt/vault/a.md'", 'The vault is on a read-only drive.'],
		[
			"ENOENT: no such file or directory, open '/vault/gone/a.md'",
			'The note or its folder no longer exists.',
		],
	])('gives the raw file-system error %s as a plain reason', (raw, reason) => {
		expect(
			noteFailureNotice('Tavern')(
				'complete “Renew domain”',
				Option.some(raw),
				TASK_WRITE_NEXT_STEP,
			),
		).toBe(`Tavern could not complete “Renew domain”. ${reason} ${TASK_WRITE_NEXT_STEP}`);
	});

	it('keeps any other reason, and a missing one, as a plain failure notice does', () => {
		expect(
			noteFailureNotice('Tavern')('move the task', Option.some('The task is gone'), 'Refresh'),
		).toBe('Tavern could not move the task. The task is gone. Refresh.');
		expect(noteFailureNotice('Tavern')('move the task', Option.none(), 'Refresh')).toBe(
			'Tavern could not move the task. Refresh.',
		);
	});
});

describe('task subject', () => {
	it('quotes the task text, or says "the task" when it is unknown or blank', () => {
		expect(taskSubject(Option.some('Renew domain'))).toBe('“Renew domain”');
		expect(taskSubject(Option.some('  Renew domain '))).toBe('“Renew domain”');
		expect(taskSubject(Option.none())).toBe('the task');
		expect(taskSubject(Option.some('   '))).toBe('the task');
	});

	it('cuts a long task text short with an ellipsis', () => {
		const long = `${'a'.repeat(58)} bcdef`;
		expect(taskSubject(Option.some('x'.repeat(60)))).toBe(`“${'x'.repeat(60)}”`);
		expect(taskSubject(Option.some(long))).toBe(`“${'a'.repeat(58)}…”`);
	});
});
