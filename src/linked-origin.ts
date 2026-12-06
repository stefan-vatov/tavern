import { Option } from 'effect';
import { endpoints, type DailyTaskLink } from './linked-task-operations';

const BLOCK_PREFIX = 'block:';

/** The block ID of a parsed task ID (`block:abc`), or none for a task without one. */
const taskBlockId = (taskId: string): Option.Option<string> =>
	Option.liftPredicate(taskId, (id) => id.startsWith(BLOCK_PREFIX)).pipe(
		Option.map((id) => id.slice(BLOCK_PREFIX.length)),
	);

/**
 * The note a linked task in `path` is linked to: its link's source when that lies elsewhere,
 * otherwise the first copy in another note. None for a task without a registered link.
 */
const linkedOrigin = (
	links: readonly DailyTaskLink[],
	path: string,
	taskId: string,
): Option.Option<string> =>
	taskBlockId(taskId).pipe(
		Option.flatMap((blockId) =>
			Option.fromNullable(
				links.find((link) =>
					endpoints(link).some(
						(endpoint) => endpoint.path === path && endpoint.blockId === blockId,
					),
				),
			),
		),
		Option.flatMap((link) =>
			Option.fromNullable(endpoints(link).find((endpoint) => endpoint.path !== path)),
		),
		Option.map((endpoint) => endpoint.path),
	);

export default linkedOrigin;
