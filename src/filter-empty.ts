import { Option } from 'effect';

const EMPTY = 0;

/** The words a filter is searching for, or none when it is blank. */
const activeFilter = (query: string): Option.Option<string> =>
	Option.liftPredicate(query.trim(), (words) => words.length > EMPTY);

/** A filter that matches nothing: "No tasks match “zzz”." */
const filterNoMatchLabel = (query: string): string => `No tasks match “${query.trim()}”.`;

export { activeFilter, filterNoMatchLabel };
