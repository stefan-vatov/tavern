/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { landingElapsed } from '../src/landing';

describe('landing elapsed', () => {
	it('starts a landing from the beginning while it waits to be drawn, then gives up', () => {
		expect(landingElapsed(1000, { duration: 700, landedAt: Option.none(), until: 3000 })).toEqual(
			Option.some(0),
		);
		expect(landingElapsed(3000, { duration: 700, landedAt: Option.none(), until: 3000 })).toEqual(
			Option.some(0),
		);
		expect(landingElapsed(3001, { duration: 700, landedAt: Option.none(), until: 3000 })).toEqual(
			Option.none(),
		);
	});

	it('continues a drawn landing where its fade had reached, until the fade is over', () => {
		expect(
			landingElapsed(1200, { duration: 700, landedAt: Option.some(1000), until: 3000 }),
		).toEqual(Option.some(200));
		expect(
			landingElapsed(1699, { duration: 700, landedAt: Option.some(1000), until: 3000 }),
		).toEqual(Option.some(699));
		expect(
			landingElapsed(1700, { duration: 700, landedAt: Option.some(1000), until: 3000 }),
		).toEqual(Option.none());
		expect(
			landingElapsed(2100, { duration: 1200, landedAt: Option.some(1000), until: 3000 }),
		).toEqual(Option.some(1100));
	});
});
