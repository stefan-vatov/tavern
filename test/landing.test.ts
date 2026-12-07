/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { landingElapsed } from '../src/landing';

describe('landing elapsed', () => {
	it('starts a landing from the beginning while it waits to be drawn, then gives up', () => {
		expect(landingElapsed(1000, 3000, Option.none())).toEqual(Option.some(0));
		expect(landingElapsed(3000, 3000, Option.none())).toEqual(Option.some(0));
		expect(landingElapsed(3001, 3000, Option.none())).toEqual(Option.none());
	});

	it('continues a drawn landing where its fade had reached, until the fade is over', () => {
		expect(landingElapsed(1200, 3000, Option.some(1000))).toEqual(Option.some(200));
		expect(landingElapsed(1699, 3000, Option.some(1000))).toEqual(Option.some(699));
		expect(landingElapsed(1700, 3000, Option.some(1000))).toEqual(Option.none());
	});
});
