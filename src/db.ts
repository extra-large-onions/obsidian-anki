import { AnkiDB, Deck, WordCard } from './types';

export class AnkiDatabase {
	private db: AnkiDB;
	private readonly save: () => Promise<void>;

	constructor(db: AnkiDB, save: () => Promise<void>) {
		this.db = db;
		this.save = save;
	}

	static empty(): AnkiDB {
		return { version: '1.0', decks: [] };
	}

	getDB(): AnkiDB {
		return this.db;
	}

	getDecks(): Deck[] {
		return this.db.decks;
	}

	getDeck(id: string): Deck | undefined {
		return this.db.decks.find(d => d.id === id);
	}

	getFirstDeckId(): string | null {
		return this.db.decks[0]?.id ?? null;
	}

	async addDeck(deck: Deck): Promise<void> {
		this.db.decks.push(deck);
		await this.save();
	}

	async addCard(deckId: string, card: WordCard): Promise<void> {
		const deck = this.requireDeck(deckId);
		deck.cards.push(card);
		deck.updatedAt = Date.now();
		await this.save();
	}

	async updateCard(deckId: string, card: WordCard): Promise<void> {
		const deck = this.requireDeck(deckId);
		const idx = deck.cards.findIndex(c => c.id === card.id);
		if (idx === -1) throw new Error(`Card ${card.id} not found`);
		deck.cards[idx] = card;
		deck.updatedAt = Date.now();
		await this.save();
	}

	async deleteCard(deckId: string, cardId: string): Promise<void> {
		const deck = this.requireDeck(deckId);
		deck.cards = deck.cards.filter(c => c.id !== cardId);
		deck.updatedAt = Date.now();
		await this.save();
	}

	getAllCards(deckId: string): WordCard[] {
		return this.getDeck(deckId)?.cards ?? [];
	}

	cardExists(deckId: string, word: string): boolean {
		return this.getAllCards(deckId).some(
			c => c.word.toLowerCase() === word.toLowerCase()
		);
	}

	getStats(deckId: string) {
		const cards = this.getAllCards(deckId);
		const now = Date.now();
		const newCount = cards.filter(c => c.srs.lastReview === null).length;
		const dueCount = cards.filter(
			c => c.srs.lastReview !== null && c.srs.nextReview <= now
		).length;
		const learnedCount = cards.filter(c => c.srs.lastReview !== null).length;
		return { total: cards.length, newCount, dueCount, learnedCount };
	}

	private requireDeck(id: string): Deck {
		const deck = this.getDeck(id);
		if (!deck) throw new Error(`Deck "${id}" not found`);
		return deck;
	}
}
