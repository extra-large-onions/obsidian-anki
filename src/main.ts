import { Notice, Plugin, WorkspaceLeaf } from 'obsidian';
import { AnkiDB, AnkiSettings, PluginData } from './types';
import { AnkiDatabase } from './db';
import { LLMClient } from './llm';
import { createSampleDeck } from './data/sample-deck';
import { AddWordModal } from './modals/add-word-modal';
import { AnalyzeModal } from './modals/analyze-modal';
import { ReviewView, REVIEW_VIEW_TYPE } from './views/review-view';
import { AnkiSettingTab, DEFAULT_SETTINGS } from './settings';

export default class AnkiPlugin extends Plugin {
	settings: AnkiSettings;
	db: AnkiDatabase;
	private llm: LLMClient;

	async onload() {
		await this.loadPluginData();

		this.db = new AnkiDatabase(
			this.getData().db,
			() => this.saveData(this.getData())
		);

		// First-run: seed sample deck
		if (!this.settings.dbInitialized) {
			if (this.db.getDecks().length === 0) {
				await this.db.addDeck(createSampleDeck());
			}
			this.settings.dbInitialized = true;
			if (!this.settings.defaultDeckId) {
				this.settings.defaultDeckId = this.db.getFirstDeckId() ?? '';
			}
			await this.saveData(this.getData());
		}

		this.refreshLLM();
		this.registerView(REVIEW_VIEW_TYPE, leaf => new ReviewView(
			leaf, this.db, this.settings, this.getActiveDeckId(), () => this.saveData(this.getData())
		));

		// Ribbon icons
		this.addRibbonIcon('layers', 'Start Anki Review', () => void this.openReview());
		this.addRibbonIcon('plus-circle', 'Add Word', () => this.openAddWord());
		this.addRibbonIcon('search', 'Analyze Sentence', () => this.openAnalyze());

		// Commands
		this.addCommand({
			id: 'anki-open-review',
			name: 'Open daily review',
			callback: () => void this.openReview(),
		});
		this.addCommand({
			id: 'anki-add-word',
			name: 'Add new word',
			callback: () => this.openAddWord(),
		});
		this.addCommand({
			id: 'anki-analyze-sentence',
			name: 'Analyze sentence with LLM',
			callback: () => this.openAnalyze(),
		});

		this.addSettingTab(new AnkiSettingTab(this.app, this));

		// Auto-open review on startup if cards are due
		this.app.workspace.onLayoutReady(() => {
			const deckId = this.getActiveDeckId();
			if (!deckId) return;
			const stats = this.db.getStats(deckId);
			if (stats.dueCount > 0 || stats.newCount > 0) {
				new Notice(`Anki: ${stats.dueCount} due, ${stats.newCount} new — click the layers icon to start.`);
			}
		});
	}

	onunload() {
		this.app.workspace.detachLeavesOfType(REVIEW_VIEW_TYPE);
	}

	// ── Data ──────────────────────────────────────────────────────────────

	private storedDB: AnkiDB = AnkiDatabase.empty();

	getData(): PluginData {
		return { settings: this.settings, db: this.storedDB };
	}

	private async loadPluginData() {
		const raw = await this.loadData() as Partial<PluginData> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, raw?.settings ?? {});
		this.storedDB = raw?.db ?? AnkiDatabase.empty();
	}

	// ── Helpers ───────────────────────────────────────────────────────────

	getActiveDeckId(): string {
		if (this.settings.defaultDeckId) return this.settings.defaultDeckId;
		return this.db.getFirstDeckId() ?? '';
	}

	refreshLLM() {
		this.llm = new LLMClient(
			this.settings.openrouterApiKey,
			this.settings.openrouterModel
		);
	}

	// ── UI ────────────────────────────────────────────────────────────────

	async openReview() {
		const deckId = this.getActiveDeckId();
		if (!deckId) { new Notice('No deck found. Reload Obsidian.'); return; }

		const existing = this.app.workspace.getLeavesOfType(REVIEW_VIEW_TYPE);
		const existingLeaf = existing[0];
		if (existingLeaf) {
			this.app.workspace.revealLeaf(existingLeaf);
			(existingLeaf.view as ReviewView).render();
			return;
		}

		const leaf = this.app.workspace.getLeaf('tab');
		if (!leaf) return;
		await leaf.setViewState({ type: REVIEW_VIEW_TYPE, active: true });
		this.app.workspace.revealLeaf(leaf);
	}

	openAddWord() {
		const deckId = this.getActiveDeckId();
		if (!deckId) { new Notice('No deck found.'); return; }
		new AddWordModal(this.app, this.db, deckId, () => {
			// refresh review view if open
			const leaves = this.app.workspace.getLeavesOfType(REVIEW_VIEW_TYPE);
			leaves.forEach(l => (l.view as ReviewView).render());
		}).open();
	}

	openAnalyze() {
		const deckId = this.getActiveDeckId();
		if (!deckId) { new Notice('No deck found.'); return; }
		new AnalyzeModal(this.app, this.llm, this.db, deckId, () => {
			const leaves = this.app.workspace.getLeavesOfType(REVIEW_VIEW_TYPE);
			leaves.forEach(l => (l.view as ReviewView).render());
		}).open();
	}
}
