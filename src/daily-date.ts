import { Option } from 'effect';

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_OFFSET = 1;
/** Midday, so no daylight-saving shift can move the date to a neighbouring day. */
const MIDDAY = 12;

/** The calendar date of a `YYYY-MM-DD` day, or none when the text is not a real day. */
const dayDate = (day: string): Option.Option<Date> =>
	Option.fromNullable(DAY_PATTERN.exec(day)).pipe(
		Option.map(([, year, month, date]) => ({
			date: Number(date),
			month: Number(month) - MONTH_OFFSET,
			year: Number(year),
		})),
		Option.map((parts) => ({
			parts,
			value: new Date(parts.year, parts.month, parts.date, MIDDAY),
		})),
		// Rolled-over dates such as 2026-02-30 are not real days.
		Option.filter(
			({ parts, value }) =>
				value.getFullYear() === parts.year &&
				value.getMonth() === parts.month &&
				value.getDate() === parts.date,
		),
		Option.map(({ value }) => value),
	);

/** The log header's date: "Saturday, December 6, 2026"; an unreadable day is shown as written. */
const dailyDateLabel = (day: string, locale?: string): string =>
	Option.match(dayDate(day), {
		onNone: () => day,
		onSome: (date) =>
			new Intl.DateTimeFormat(locale, {
				day: 'numeric',
				month: 'long',
				weekday: 'long',
				year: 'numeric',
			}).format(date),
	});

/** The header's date in a narrow log: "Sun, Dec 6, 2026"; an unreadable day is shown as written. */
const dailyDateShortLabel = (day: string, locale?: string): string =>
	Option.match(dayDate(day), {
		onNone: () => day,
		onSome: (date) =>
			new Intl.DateTimeFormat(locale, {
				day: 'numeric',
				month: 'short',
				weekday: 'short',
				year: 'numeric',
			}).format(date),
	});

/** The header's date in the narrowest log, without its year: "Sun, Dec 6". */
const dailyDateCompactLabel = (day: string, locale?: string): string =>
	Option.match(dayDate(day), {
		onNone: () => day,
		onSome: (date) =>
			new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', weekday: 'short' }).format(
				date,
			),
	});

/** The empty state of a day without a note: "No log for Thursday, December 3." */
const dailyEmptyLabel = (day: string, locale?: string): string =>
	Option.match(dayDate(day), {
		onNone: () => `No log for ${day}.`,
		onSome: (date) =>
			`No log for ${new Intl.DateTimeFormat(locale, {
				day: 'numeric',
				month: 'long',
				weekday: 'long',
			}).format(date)}.`,
	});

export { dailyDateCompactLabel, dailyDateLabel, dailyDateShortLabel, dailyEmptyLabel };
