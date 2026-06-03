import { ItemView, WorkspaceLeaf, Notice } from 'obsidian';
import { AnkiDatabase } from '../db';
import { AnkiSettings, Rating, SRSData, WordCard } from '../types';
import { applyRating, getDueCards, getNewCards, todayKey } from '../srs';

export const REVIEW_VIEW_TYPE = 'anki-review-view';

export class ReviewView extends ItemView {
	private db: AnkiDatabase;
	private settings: AnkiSettings;
	private deckId: string;
	private saveSettings: () => Promise<void>;

	private queue: WordCard[] = [];
	private againQueue: WordCard[] = []; // cards rated "Again" shown again at end
	private currentCard: WordCard | null = null;
	private showAnswer = false;
	private sessionReviewed = 0;
	private sessionNew = 0;

	constructor(
		leaf: WorkspaceLeaf,
		db: AnkiDatabase,
		settings: AnkiSettings,
		deckId: string,
		saveSettings: () => Promise<void>
	) {
		super(leaf);
		this.db = db;
		this.settings = settings;
		this.deckId = deckId;
		this.saveSettings = saveSettings;
	}

	getViewType() { return REVIEW_VIEW_TYPE; }
	getDisplayText() { return 'Anki Review'; }
	getIcon() { return 'layers'; }

	async onOpen() {
		this.buildQueue();
		this.render();
		this.registerDomEvent(document, 'keydown', (e: KeyboardEvent) => {
			if (!this.currentCard) return;
			if (!this.showAnswer && e.key === ' ') {
				e.preventDefault();
				this.revealAnswer();
			}
			if (this.showAnswer) {
				const map: Partial<Record<string, Rating>> = { '1': 0, '2': 1, '3': 2, '4': 3 };
				const r = map[e.key];
				if (r !== undefined) void this.rate(r);
			}
		});
	}

	private buildQueue() {
		const today = todayKey();
		if (this.settings.dailyNewDate !== today) {
			this.settings.dailyNewCount = 0;
			this.settings.dailyNewDate = today;
		}
		const allCards = this.db.getAllCards(this.deckId);
		const due = getDueCards(allCards);
		const newLimit = Math.max(0, this.settings.newCardsPerDay - this.settings.dailyNewCount);
		const newCards = getNewCards(allCards, newLimit);
		// Interleave: every 4 due reviews, insert 1 new card
		this.queue = this.interleave(due, newCards);
		this.nextCard();
	}

	private interleave(due: WordCard[], newCards: WordCard[]): WordCard[] {
		const result: WordCard[] = [];
		let ni = 0;
		due.forEach((c, i) => {
			result.push(c);
			if ((i + 1) % 4 === 0 && ni < newCards.length) result.push(newCards[ni++]!);
		});
		while (ni < newCards.length) result.push(newCards[ni++]!);
		return result;
	}

	private nextCard() {
		if (this.queue.length > 0) {
			this.currentCard = this.queue.shift()!;
		} else if (this.againQueue.length > 0) {
			this.currentCard = this.againQueue.shift()!;
		} else {
			this.currentCard = null;
		}
		this.showAnswer = false;
	}

	private revealAnswer() {
		this.showAnswer = true;
		this.render();
	}

	private async rate(rating: Rating) {
		if (!this.currentCard) return;
		const card = this.currentCard;
		const wasNew = card.srs.lastReview === null;

		const updated = { ...card, srs: applyRating(card.srs, rating) };
		try {
			await this.db.updateCard(this.deckId, updated);
		} catch (e) {
			new Notice('Save error: ' + String(e));
			return;
		}

		if (rating === 0) {
			// "Again" — put back in again queue to show later
			this.againQueue.push(updated);
		}

		if (wasNew) {
			this.sessionNew++;
			this.settings.dailyNewCount++;
			await this.saveSettings();
		}
		this.sessionReviewed++;
		this.nextCard();
		this.render();
	}

	render() {
		const { containerEl } = this;
		containerEl.empty();

		const wrap = containerEl.createDiv('anki-review-wrap');
		this.renderHeader(wrap);

		if (!this.currentCard) {
			this.renderComplete(wrap);
		} else {
			this.renderCard(wrap, this.currentCard);
		}
	}

	private renderHeader(wrap: HTMLElement) {
		const stats = this.db.getStats(this.deckId);
		const header = wrap.createDiv('anki-header');

		const deckEl = header.createDiv('anki-deck-name');
		deckEl.setText(this.db.getDeck(this.deckId)?.name ?? 'Deck');

		const statsEl = header.createDiv('anki-stats-bar');
		statsEl.createEl('span', { text: `📘 ${stats.newCount} new`, cls: 'anki-stat anki-stat-new' });
		statsEl.createEl('span', { text: `🔁 ${stats.dueCount} due`, cls: 'anki-stat anki-stat-due' });
		statsEl.createEl('span', { text: `✅ ${this.sessionReviewed} done`, cls: 'anki-stat anki-stat-done' });

		const queueEl = header.createDiv('anki-queue-bar');
		const remaining = this.queue.length + this.againQueue.length + (this.currentCard ? 1 : 0);
		queueEl.setText(`${remaining} remaining`);
	}

	private renderCard(wrap: HTMLElement, card: WordCard) {
		const cardEl = wrap.createDiv('anki-card');

		// Front
		const front = cardEl.createDiv('anki-card-front');
		if (card.partOfSpeech) {
			front.createEl('span', { text: card.partOfSpeech, cls: 'anki-pos-tag' });
		}
		front.createEl('h1', { text: card.word, cls: 'anki-word' });
		if (card.context) {
			const ctx = front.createDiv('anki-context-hint');
			// Show the sentence with the word blanked
			const blanked = card.context.sentence.replace(
				new RegExp(`\\b${card.word}\\b`, 'gi'),
				'_____'
			);
			ctx.createEl('span', { text: `"${blanked}"`, cls: 'anki-blanked-sentence' });
			ctx.createEl('span', { text: ` — ${card.context.source}`, cls: 'anki-source-hint' });
		}

		if (!this.showAnswer) {
			const btn = wrap.createEl('button', {
				text: 'Show Answer',
				cls: 'anki-show-answer-btn mod-cta',
			});
			btn.addEventListener('click', () => this.revealAnswer());
			wrap.createEl('p', { text: 'or press Space', cls: 'anki-hint' });
			return;
		}

		// Back
		const back = cardEl.createDiv('anki-card-back');
		back.createEl('hr');

		if (card.pronunciation) {
			back.createEl('p', { text: card.pronunciation, cls: 'anki-pronunciation' });
		}

		back.createEl('p', { text: card.definition, cls: 'anki-definition' });

		if (card.examples.length > 0) {
			const exList = back.createEl('ul', { cls: 'anki-examples' });
			card.examples.forEach(ex => exList.createEl('li', { text: ex }));
		}

		if (card.context) {
			const ctx = back.createDiv('anki-context-block');
			ctx.createEl('span', { text: `"${card.context.sentence}"`, cls: 'anki-context-sentence' });
			ctx.createEl('span', { text: ` — ${card.context.source}`, cls: 'anki-context-source' });
		}

		if (card.tags.length > 0) {
			const tagRow = back.createDiv('anki-tags');
			card.tags.forEach(t => tagRow.createEl('span', { text: t, cls: 'anki-tag' }));
		}

		// Rating buttons
		this.renderRatingButtons(wrap, card.srs);
	}

	private renderRatingButtons(wrap: HTMLElement, srs: SRSData) {
		const btnWrap = wrap.createDiv('anki-rating-buttons');

		const projected = (r: Rating): string => {
			const next = applyRating(srs, r);
			const d = next.interval;
			if (d < 1) return '<1d';
			if (d === 1) return '1d';
			if (d < 30) return `${d}d`;
			if (d < 365) return `${Math.round(d / 30)}mo`;
			return `${(d / 365).toFixed(1)}y`;
		};

		const ratings: { r: Rating; label: string; cls: string; key: string }[] = [
			{ r: 0, label: 'Again', cls: 'anki-btn-again', key: '1' },
			{ r: 1, label: 'Hard', cls: 'anki-btn-hard', key: '2' },
			{ r: 2, label: 'Good', cls: 'anki-btn-good', key: '3' },
			{ r: 3, label: 'Easy', cls: 'anki-btn-easy', key: '4' },
		];

		ratings.forEach(({ r, label, cls, key }) => {
			const btn = btnWrap.createEl('button', { cls: `anki-rating-btn ${cls}` });
			btn.createEl('span', { text: `${label}`, cls: 'anki-btn-label' });
			btn.createEl('span', { text: `${projected(r)}  [${key}]`, cls: 'anki-btn-interval' });
			btn.addEventListener('click', () => void this.rate(r));
		});
	}

	private renderComplete(wrap: HTMLElement) {
		const done = wrap.createDiv('anki-session-complete');
		done.createEl('div', { text: '🎉', cls: 'anki-complete-icon' });
		done.createEl('h2', { text: "You're done for today!" });
		done.createEl('p', {
			text: `Reviewed ${this.sessionReviewed} cards (${this.sessionNew} new).`,
		});
		const stats = this.db.getStats(this.deckId);
		done.createEl('p', {
			text: `Total learned: ${stats.learnedCount} / ${stats.total}`,
		});
	}

	async onClose() {
		// nothing extra to clean up
	}
}
