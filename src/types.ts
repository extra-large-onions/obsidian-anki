export type Rating = 0 | 1 | 2 | 3; // Again, Hard, Good, Easy

export const RATING_LABELS: Record<Rating, string> = {
	0: 'Again',
	1: 'Hard',
	2: 'Good',
	3: 'Easy',
};

export interface ReviewRecord {
	date: number;
	rating: Rating;
	interval: number;
}

export interface SRSData {
	interval: number;       // days until next review
	repetition: number;     // successful review count
	easeFactor: number;     // SM-2 E-Factor, starts at 2.5
	nextReview: number;     // unix timestamp (ms)
	lastReview: number | null;
	history: ReviewRecord[];
}

export interface WordContext {
	sentence: string;
	source: string; // e.g. "Movie: Inception (2010)"
}

export interface WordCard {
	id: string;
	word: string;
	definition: string;
	pronunciation?: string;
	partOfSpeech?: string;
	examples: string[];
	context?: WordContext;
	tags: string[];
	createdAt: number;
	srs: SRSData;
}

export interface Deck {
	id: string;
	name: string;
	description: string;
	cards: WordCard[];
	createdAt: number;
	updatedAt: number;
}

export interface AnkiDB {
	version: string;
	decks: Deck[];
}

export interface AnalyzedWord {
	word: string;
	definition: string;
	partOfSpeech: string;
	example: string;
	difficulty: 'easy' | 'medium' | 'hard';
}

export interface SentenceAnalysis {
	original: string;
	grammar: string;
	tone: string;
	vocabulary: AnalyzedWord[];
	summary: string;
}

export interface AnkiSettings {
	openrouterApiKey: string;
	openrouterModel: string;
	newCardsPerDay: number;
	defaultDeckId: string;
	dbInitialized: boolean;
	dailyNewCount: number;
	dailyNewDate: string; // YYYY-MM-DD
}

export interface PluginData {
	settings: AnkiSettings;
	db: AnkiDB;
}
