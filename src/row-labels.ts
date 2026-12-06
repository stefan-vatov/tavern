/** A part of a control's accessible name: a hidden word, or an element whose text is shown. */
type LabelPart = HTMLElement | string;

const NONE = 0;
const STEP = 1;
let instances = NONE;

/**
 * Names row controls with `aria-labelledby`, from the visible task text and hidden verbs.
 * Obsidian turns every `aria-label` into a hover tooltip, and on rows those tooltips would only
 * repeat the text beside them; a labelledby name gives assistive technology the same words
 * without the tooltip.
 */
class RowLabels {
	private readonly prefix: string;
	private readonly words = new Map<string, HTMLElement>();
	private container: HTMLElement | undefined;
	private count = NONE;

	constructor(private readonly host: HTMLElement) {
		instances += STEP;
		this.prefix = `tavern-label-${instances}`;
	}

	/** Names `element` by its parts in order, replacing any tooltip-producing `aria-label`. */
	label(element: HTMLElement, parts: readonly LabelPart[]): void {
		element.removeAttribute('aria-label');
		element.setAttribute(
			'aria-labelledby',
			parts
				.map((part) => {
					if (typeof part === 'string') {
						return this.word(part);
					}
					return this.id(part);
				})
				.join(' '),
		);
	}

	private id(element: HTMLElement): string {
		const existing = element.getAttribute('id');
		if (existing) {
			return existing;
		}
		this.count += STEP;
		const id = `${this.prefix}-${this.count}`;
		element.setAttribute('id', id);
		return id;
	}

	/** A visually hidden span holding `word`, shared by every control that uses it. */
	private word(word: string): string {
		const existing = this.words.get(word);
		if (existing && this.host.contains(existing)) {
			return this.id(existing);
		}
		if (!this.container || !this.host.contains(this.container)) {
			this.container = this.host.createDiv({ cls: 'tavern-visually-hidden' });
			this.words.clear();
		}
		const span = this.container.createSpan({ text: word });
		this.words.set(word, span);
		return this.id(span);
	}
}

export { RowLabels, type LabelPart };
