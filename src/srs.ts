import { Rating, SRSData, WordCard } from './types';

const DEFAULT_EASE_FACTOR = 2.5;
const MIN_EASE_FACTOR = 1.3;
const MAX_EASE_FACTOR = 3.0;

export function createNewSRS(): SRSData {
	return {
		interval: 0,
		repetition: 0,
		easeFactor: DEFAULT_EASE_FACTOR,
		nextReview: Date.now(),
		lastReview: null,
		history: [],
	};
}

export function applyRating(srs: SRSData, rating: Rating): SRSData {
	const now = Date.now();
	let { interval, repetition, easeFactor } = srs;

	switch (rating) {
		case 0: // Again — reset
			interval = 1;
			repetition = 0;
			easeFactor = Math.max(MIN_EASE_FACTOR, easeFactor - 0.2);
			break;
		case 1: // Hard — slow growth
			interval = Math.max(1, Math.round(interval * 1.2));
			easeFactor = Math.max(MIN_EASE_FACTOR, easeFactor - 0.15);
			break;
		case 2: // Good — standard SM-2
			if (repetition === 0) interval = 1;
			else if (repetition === 1) interval = 6;
			else interval = Math.round(interval * easeFactor);
			repetition += 1;
			break;
		case 3: // Easy — accelerated
			if (repetition === 0) interval = 4;
			else if (repetition === 1) interval = 10;
			else interval = Math.round(interval * easeFactor * 1.3);
			easeFactor = Math.min(MAX_EASE_FACTOR, easeFactor + 0.15);
			repetition += 1;
			break;
	}

	return {
		interval,
		repetition,
		easeFactor,
		nextReview: now + interval * 24 * 60 * 60 * 1000,
		lastReview: now,
		history: [...srs.history, { date: now, rating, interval }],
	};
}

export function isDue(srs: SRSData): boolean {
	return Date.now() >= srs.nextReview;
}

export function isNew(srs: SRSData): boolean {
	return srs.lastReview === null;
}

export function getDueCards(cards: WordCard[]): WordCard[] {
	return cards.filter(c => !isNew(c.srs) && isDue(c.srs));
}

export function getNewCards(cards: WordCard[], limit: number): WordCard[] {
	return cards.filter(c => isNew(c.srs)).slice(0, limit);
}

export function formatInterval(srs: SRSData): string {
	if (isNew(srs)) return 'New';
	const days = srs.interval;
	if (days < 1) return '<1d';
	if (days === 1) return '1d';
	if (days < 30) return `${days}d`;
	if (days < 365) return `${Math.round(days / 30)}mo`;
	return `${(days / 365).toFixed(1)}y`;
}

export function todayKey(): string {
	return new Date().toISOString().slice(0, 10);
}
