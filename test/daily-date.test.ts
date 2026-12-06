import {
	dailyDateCompactLabel,
	dailyDateLabel,
	dailyDateShortLabel,
	dailyEmptyLabel,
} from '../src/daily-date';

describe('daily date labels', () => {
	it('names the weekday, month, day and year of the log header', () => {
		expect(dailyDateLabel('2026-12-06', 'en-US')).toBe('Sunday, December 6, 2026');
		expect(dailyDateLabel('2026-09-30', 'en-US')).toBe('Wednesday, September 30, 2026');
		expect(dailyDateLabel('2024-02-29', 'en-US')).toBe('Thursday, February 29, 2024');
	});

	it('follows the locale it is given', () => {
		expect(dailyDateLabel('2026-12-06', 'en-GB')).toBe('Sunday, 6 December 2026');
	});

	it('abbreviates the weekday and month for a narrow log', () => {
		expect(dailyDateShortLabel('2026-12-06', 'en-US')).toBe('Sun, Dec 6, 2026');
		expect(dailyDateShortLabel('2026-09-30', 'en-US')).toBe('Wed, Sep 30, 2026');
		expect(dailyDateShortLabel('2026-02-30', 'en-US')).toBe('2026-02-30');
	});

	it('drops the year for the narrowest log', () => {
		expect(dailyDateCompactLabel('2026-12-06', 'en-US')).toBe('Sun, Dec 6');
		expect(dailyDateCompactLabel('2026-09-30', 'en-US')).toBe('Wed, Sep 30');
		expect(dailyDateCompactLabel('2026-02-30', 'en-US')).toBe('2026-02-30');
	});

	it('names the missing day without its year in the empty state', () => {
		expect(dailyEmptyLabel('2026-12-03', 'en-US')).toBe('No log for Thursday, December 3.');
		expect(dailyEmptyLabel('2027-01-01', 'en-US')).toBe('No log for Friday, January 1.');
	});

	it('shows a day that is not a real date as written', () => {
		expect(dailyDateLabel('2026-02-30', 'en-US')).toBe('2026-02-30');
		expect(dailyDateLabel('2026-13-01', 'en-US')).toBe('2026-13-01');
		expect(dailyDateLabel('2026-12-6', 'en-US')).toBe('2026-12-6');
		expect(dailyDateLabel('', 'en-US')).toBe('');
		expect(dailyEmptyLabel('2026-02-30', 'en-US')).toBe('No log for 2026-02-30.');
	});

	it('rejects days that roll over into the next month or year', () => {
		expect(dailyDateLabel('2026-04-31', 'en-US')).toBe('2026-04-31');
		expect(dailyDateLabel('2025-02-29', 'en-US')).toBe('2025-02-29');
		expect(dailyDateLabel('2026-12-32', 'en-US')).toBe('2026-12-32');
	});
});
