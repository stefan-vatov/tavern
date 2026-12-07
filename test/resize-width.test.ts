/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { keyTravel, resizedWidth, savedWidth } from '../src/resize-width';

describe('resized width', () => {
	it('grows a left pane with the pointer and a right pane against it', () => {
		expect(
			resizedWidth({
				direction: 'with-pointer',
				max: 520,
				min: 200,
				pointerTravel: 20,
				startWidth: 240,
			}),
		).toBe(260);
		expect(
			resizedWidth({
				direction: 'against-pointer',
				max: 700,
				min: 300,
				pointerTravel: -50,
				startWidth: 400,
			}),
		).toBe(450);
		expect(
			resizedWidth({
				direction: 'against-pointer',
				max: 700,
				min: 300,
				pointerTravel: 50,
				startWidth: 400,
			}),
		).toBe(350);
	});

	it('keeps the width between its limits', () => {
		expect(
			resizedWidth({
				direction: 'with-pointer',
				max: 520,
				min: 200,
				pointerTravel: 900,
				startWidth: 240,
			}),
		).toBe(520);
		expect(
			resizedWidth({
				direction: 'against-pointer',
				max: 700,
				min: 300,
				pointerTravel: 900,
				startWidth: 400,
			}),
		).toBe(300);
	});

	it('lets the minimum win when the room is smaller than it', () => {
		expect(
			resizedWidth({
				direction: 'against-pointer',
				max: 240,
				min: 300,
				pointerTravel: -100,
				startWidth: 300,
			}),
		).toBe(300);
	});

	it('does not limit the width when the maximum cannot be measured', () => {
		expect(
			resizedWidth({
				direction: 'against-pointer',
				max: Number.NaN,
				min: 300,
				pointerTravel: -500,
				startWidth: 400,
			}),
		).toBe(900);
	});
});

describe('key travel', () => {
	it('moves a divider one step left or right and ignores other keys', () => {
		expect(keyTravel('ArrowLeft')).toEqual(Option.some(-16));
		expect(keyTravel('ArrowRight')).toEqual(Option.some(16));
		expect(keyTravel('ArrowUp')).toEqual(Option.none());
		expect(keyTravel('Enter')).toEqual(Option.none());
	});
});

describe('saved width', () => {
	it('restores a stored width of finite, positive pixels', () => {
		expect(savedWidth(320)).toEqual(Option.some(320));
		expect(savedWidth(287.5)).toEqual(Option.some(287.5));
	});

	it('ignores stored values that are not a usable width', () => {
		for (const value of [
			undefined,
			null,
			'320',
			0,
			-40,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			{},
		]) {
			expect(savedWidth(value)).toEqual(Option.none());
		}
	});
});
