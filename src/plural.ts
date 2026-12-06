const ONE = 1;

/** A count with its noun, singular for exactly one: "1 task", "0 tasks", "3 open tasks". */
const countLabel = (count: number, singular: string, plural = `${singular}s`): string => {
	if (count === ONE) {
		return `${count} ${singular}`;
	}
	return `${count} ${plural}`;
};

export default countLabel;
