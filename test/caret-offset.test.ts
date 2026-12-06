/* eslint-disable eslint/no-magic-numbers */
import { Option } from 'effect';
import { caretOffsetInText } from '../src/caret-offset';

describe('caretOffsetInText', () => {
	it('should map a caret in plain text to the same offset in the source', () => {
		expect(caretOffsetInText('Renew domain', ['Renew domain'], { node: 0, offset: 0 })).toEqual(
			Option.some(0),
		);
		expect(caretOffsetInText('Renew domain', ['Renew domain'], { node: 0, offset: 6 })).toEqual(
			Option.some(6),
		);
		expect(caretOffsetInText('Renew domain', ['Renew domain'], { node: 0, offset: 12 })).toEqual(
			Option.some(12),
		);
	});

	it('should count the text of earlier nodes when the label splits the text', () => {
		expect(caretOffsetInText('Renew domain', ['Renew ', 'domain'], { node: 1, offset: 2 })).toEqual(
			Option.some(8),
		);
	});

	it('should keep the caret inside the node it landed in', () => {
		expect(caretOffsetInText('abc', ['a', 'bc'], { node: 1, offset: 9 })).toEqual(Option.some(3));
		expect(caretOffsetInText('abc', ['a', 'bc'], { node: 1, offset: -4 })).toEqual(Option.some(1));
	});

	it('should give no offset when the label shows something other than the source', () => {
		expect(
			caretOffsetInText('Read [[Studio]] notes', ['Read ', 'Studio', ' notes'], {
				node: 0,
				offset: 2,
			}),
		).toEqual(Option.none());
		expect(caretOffsetInText('', ['Untitled task'], { node: 0, offset: 3 })).toEqual(Option.none());
	});

	it('should give no offset for a node outside the label', () => {
		expect(caretOffsetInText('abc', ['abc'], { node: 1, offset: 0 })).toEqual(Option.none());
		expect(caretOffsetInText('abc', ['abc'], { node: -1, offset: 0 })).toEqual(Option.none());
	});
});
