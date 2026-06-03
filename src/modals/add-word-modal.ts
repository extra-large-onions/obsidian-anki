import { App, Modal, Notice, Setting } from 'obsidian';
import { AnkiDatabase } from '../db';
import { WordCard } from '../types';
import { createNewSRS } from '../srs';

function randomId(): string {
	return 'card-' + Math.random().toString(36).slice(2, 10);
}

export class AddWordModal extends Modal {
	private db: AnkiDatabase;
	private deckId: string;
	private onSaved?: () => void;

	private word = '';
	private definition = '';
	private pronunciation = '';
	private partOfSpeech = 'noun';
	private contextSentence = '';
	private contextSource = '';
	private examplesRaw = '';
	private tagsRaw = '';

	constructor(app: App, db: AnkiDatabase, deckId: string, onSaved?: () => void) {
		super(app);
		this.db = db;
		this.deckId = deckId;
		this.onSaved = onSaved;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('anki-modal');

		contentEl.createEl('h2', { text: 'Add New Word' });

		new Setting(contentEl)
			.setName('Word')
			.setDesc('The word or phrase to learn')
			.addText(t => t
				.setPlaceholder('e.g. ephemeral')
				.onChange(v => { this.word = v.trim(); }));

		new Setting(contentEl)
			.setName('Definition')
			.setDesc('Clear, concise definition')
			.addTextArea(t => {
				t.setPlaceholder('e.g. Lasting for a very short time.')
					.onChange(v => { this.definition = v.trim(); });
				t.inputEl.rows = 3;
			});

		new Setting(contentEl)
			.setName('Pronunciation')
			.setDesc('IPA or phonetic spelling (optional)')
			.addText(t => t
				.setPlaceholder('e.g. /ɪˈfem.ər.əl/')
				.onChange(v => { this.pronunciation = v.trim(); }));

		new Setting(contentEl)
			.setName('Part of speech')
			.addDropdown(d => d
				.addOptions({
					noun: 'Noun', verb: 'Verb', adjective: 'Adjective',
					adverb: 'Adverb', phrase: 'Phrase', other: 'Other',
				})
				.setValue(this.partOfSpeech)
				.onChange(v => { this.partOfSpeech = v; }));

		new Setting(contentEl)
			.setName('Context sentence')
			.setDesc('The sentence where you encountered this word')
			.addTextArea(t => {
				t.setPlaceholder('e.g. "The ephemeral nature of the dream left him unsettled."')
					.onChange(v => { this.contextSentence = v.trim(); });
				t.inputEl.rows = 3;
			});

		new Setting(contentEl)
			.setName('Context source')
			.setDesc('Where the sentence is from')
			.addText(t => t
				.setPlaceholder('e.g. Movie: Inception (2010)')
				.onChange(v => { this.contextSource = v.trim(); }));

		new Setting(contentEl)
			.setName('Example sentences')
			.setDesc('One or two examples (separate with a newline)')
			.addTextArea(t => {
				t.setPlaceholder('Line 1\nLine 2')
					.onChange(v => { this.examplesRaw = v; });
				t.inputEl.rows = 3;
			});

		new Setting(contentEl)
			.setName('Tags')
			.setDesc('Comma-separated tags')
			.addText(t => t
				.setPlaceholder('e.g. adjective, literary, emotion')
				.onChange(v => { this.tagsRaw = v; }));

		// Deck selector (if multiple decks)
		const decks = this.db.getDecks();
		if (decks.length > 1) {
			new Setting(contentEl)
				.setName('Deck')
				.addDropdown(d => {
					decks.forEach(dk => d.addOption(dk.id, dk.name));
					d.setValue(this.deckId).onChange(v => { this.deckId = v; });
				});
		}

		const btnRow = contentEl.createDiv('anki-modal-buttons');

		const saveBtn = btnRow.createEl('button', { text: 'Add Card', cls: 'mod-cta' });
		saveBtn.addEventListener('click', () => void this.save());

		const cancelBtn = btnRow.createEl('button', { text: 'Cancel' });
		cancelBtn.addEventListener('click', () => this.close());
	}

	private async save() {
		if (!this.word) { new Notice('Word is required.'); return; }
		if (!this.definition) { new Notice('Definition is required.'); return; }

		if (this.db.cardExists(this.deckId, this.word)) {
			new Notice(`"${this.word}" already exists in the deck.`);
			return;
		}

		const examples = this.examplesRaw
			.split('\n')
			.map(s => s.trim())
			.filter(Boolean);

		const tags = this.tagsRaw
			.split(',')
			.map(s => s.trim())
			.filter(Boolean);

		const card: WordCard = {
			id: randomId(),
			word: this.word,
			definition: this.definition,
			pronunciation: this.pronunciation || undefined,
			partOfSpeech: this.partOfSpeech,
			examples,
			context: this.contextSentence
				? { sentence: this.contextSentence, source: this.contextSource }
				: undefined,
			tags,
			createdAt: Date.now(),
			srs: createNewSRS(),
		};

		try {
			await this.db.addCard(this.deckId, card);
			new Notice(`"${this.word}" added!`);
			this.onSaved?.();
			this.close();
		} catch (e) {
			new Notice('Error saving card: ' + String(e));
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}
