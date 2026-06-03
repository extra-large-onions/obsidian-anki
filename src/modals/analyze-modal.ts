import { App, Modal, Notice, Setting } from 'obsidian';
import { LLMClient } from '../llm';
import { AnkiDatabase } from '../db';
import { AnalyzedWord, SentenceAnalysis, WordCard } from '../types';
import { createNewSRS } from '../srs';

function randomId(): string {
	return 'card-' + Math.random().toString(36).slice(2, 10);
}

export class AnalyzeModal extends Modal {
	private llm: LLMClient;
	private db: AnkiDatabase;
	private deckId: string;
	private onSaved?: () => void;

	private sentence = '';
	private source = '';
	private analysis: SentenceAnalysis | null = null;
	private loading = false;

	constructor(
		app: App,
		llm: LLMClient,
		db: AnkiDatabase,
		deckId: string,
		onSaved?: () => void
	) {
		super(app);
		this.llm = llm;
		this.db = db;
		this.deckId = deckId;
		this.onSaved = onSaved;
	}

	onOpen() {
		this.render();
	}

	private render() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('anki-modal', 'anki-analyze-modal');

		contentEl.createEl('h2', { text: 'Analyze a Sentence' });

		new Setting(contentEl)
			.setName('Sentence')
			.setDesc('Paste the sentence you want to analyze')
			.addTextArea(t => {
				t.setValue(this.sentence)
					.setPlaceholder('e.g. "The insidious nature of propaganda lies in its apparent reasonableness."')
					.onChange(v => { this.sentence = v; });
				t.inputEl.rows = 4;
				t.inputEl.style.width = '100%';
			});

		new Setting(contentEl)
			.setName('Source (optional)')
			.addText(t => t
				.setValue(this.source)
				.setPlaceholder('e.g. Book: 1984 — George Orwell')
				.onChange(v => { this.source = v.trim(); }));

		const analyzeBtn = contentEl.createEl('button', {
			text: this.loading ? 'Analyzing…' : 'Analyze',
			cls: 'mod-cta anki-analyze-btn',
		});
		analyzeBtn.disabled = this.loading;
		analyzeBtn.addEventListener('click', () => void this.analyze());

		if (this.analysis) {
			this.renderAnalysis(contentEl, this.analysis);
		}
	}

	private async analyze() {
		if (!this.sentence.trim()) {
			new Notice('Please enter a sentence.');
			return;
		}
		this.loading = true;
		this.render();

		try {
			this.analysis = await this.llm.analyzeSentence(this.sentence.trim());
		} catch (e) {
			new Notice('Analysis failed: ' + String(e));
		} finally {
			this.loading = false;
			this.render();
		}
	}

	private renderAnalysis(el: HTMLElement, a: SentenceAnalysis) {
		const section = el.createDiv('anki-analysis-results');
		section.createEl('hr');
		section.createEl('h3', { text: 'Analysis' });

		const meta = section.createDiv('anki-analysis-meta');
		meta.createEl('p', { text: `Grammar: ${a.grammar}` });
		meta.createEl('p', { text: `Tone: ${a.tone}` });
		meta.createEl('p', { text: a.summary });

		section.createEl('h3', { text: 'Vocabulary' });

		a.vocabulary.forEach(w => {
			this.renderWordRow(section, w);
		});
	}

	private renderWordRow(el: HTMLElement, w: AnalyzedWord) {
		const row = el.createDiv('anki-word-row');

		const info = row.createDiv('anki-word-info');
		info.createEl('span', { text: w.word, cls: 'anki-word-term' });
		info.createEl('span', { text: ` [${w.partOfSpeech}]`, cls: 'anki-word-pos' });
		info.createEl('span', { text: ` • ${w.difficulty}`, cls: `anki-diff-${w.difficulty}` });
		info.createEl('p', { text: w.definition, cls: 'anki-word-def' });
		info.createEl('p', { text: `"${w.example}"`, cls: 'anki-word-example' });

		const alreadyExists = this.db.cardExists(this.deckId, w.word);

		const addBtn = row.createEl('button', {
			text: alreadyExists ? 'In deck' : 'Add',
			cls: alreadyExists ? 'anki-btn-in-deck' : 'mod-cta',
		});
		addBtn.disabled = alreadyExists;

		if (!alreadyExists) {
			addBtn.addEventListener('click', async () => {
				const card = this.wordToCard(w);
				try {
					await this.db.addCard(this.deckId, card);
					addBtn.textContent = 'In deck';
					addBtn.disabled = true;
					addBtn.removeClass('mod-cta');
					addBtn.addClass('anki-btn-in-deck');
					new Notice(`"${w.word}" added!`);
					this.onSaved?.();
				} catch (e) {
					new Notice('Error: ' + String(e));
				}
			});
		}

		return row;
	}

	private wordToCard(w: AnalyzedWord): WordCard {
		return {
			id: randomId(),
			word: w.word,
			definition: w.definition,
			partOfSpeech: w.partOfSpeech,
			examples: [w.example],
			context: this.sentence.trim()
				? { sentence: this.sentence.trim(), source: this.source || 'Analyzed sentence' }
				: undefined,
			tags: [w.partOfSpeech, w.difficulty],
			createdAt: Date.now(),
			srs: createNewSRS(),
		};
	}

	onClose() {
		this.contentEl.empty();
	}
}
