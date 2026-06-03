import { App, PluginSettingTab, Setting } from 'obsidian';
import AnkiPlugin from './main';

export const DEFAULT_SETTINGS = {
	openrouterApiKey: '',
	openrouterModel: 'openai/gpt-4o-mini',
	newCardsPerDay: 20,
	defaultDeckId: '',
	dbInitialized: false,
	dailyNewCount: 0,
	dailyNewDate: '',
};

export class AnkiSettingTab extends PluginSettingTab {
	plugin: AnkiPlugin;

	constructor(app: App, plugin: AnkiPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl('h2', { text: 'Anki Vocabulary Settings' });

		// ── LLM ─────────────────────────────────────────────────────────
		containerEl.createEl('h3', { text: 'LLM (Sentence Analysis)' });

		new Setting(containerEl)
			.setName('OpenRouter API key')
			.setDesc('Get one at openrouter.ai — used for sentence analysis only.')
			.addText(t => t
				.setPlaceholder('sk-or-...')
				.setValue(this.plugin.settings.openrouterApiKey)
				.onChange(async v => {
					this.plugin.settings.openrouterApiKey = v.trim();
					this.plugin.refreshLLM();
					await this.plugin.saveData(this.plugin.getData());
				}))
			.then(s => { (s.controlEl.querySelector('input') as HTMLInputElement).type = 'password'; });

		new Setting(containerEl)
			.setName('Model')
			.setDesc('Any OpenRouter model ID, e.g. openai/gpt-4o-mini, anthropic/claude-3-haiku')
			.addText(t => t
				.setValue(this.plugin.settings.openrouterModel)
				.onChange(async v => {
					this.plugin.settings.openrouterModel = v.trim() || 'openai/gpt-4o-mini';
					this.plugin.refreshLLM();
					await this.plugin.saveData(this.plugin.getData());
				}));

		// ── SRS ─────────────────────────────────────────────────────────
		containerEl.createEl('h3', { text: 'Spaced Repetition' });

		new Setting(containerEl)
			.setName('New cards per day')
			.setDesc('Maximum new cards introduced each day (per deck).')
			.addSlider(s => s
				.setLimits(5, 100, 5)
				.setValue(this.plugin.settings.newCardsPerDay)
				.setDynamicTooltip()
				.onChange(async v => {
					this.plugin.settings.newCardsPerDay = v;
					await this.plugin.saveData(this.plugin.getData());
				}));

		// ── Deck ─────────────────────────────────────────────────────────
		containerEl.createEl('h3', { text: 'Decks' });

		const decks = this.plugin.db.getDecks();
		if (decks.length > 1) {
			new Setting(containerEl)
				.setName('Default deck')
				.addDropdown(d => {
					decks.forEach(dk => d.addOption(dk.id, dk.name));
					d.setValue(this.plugin.settings.defaultDeckId)
						.onChange(async v => {
							this.plugin.settings.defaultDeckId = v;
							await this.plugin.saveData(this.plugin.getData());
						});
				});
		} else {
			containerEl.createEl('p', {
				text: `Active deck: ${decks[0]?.name ?? 'none'}`,
				cls: 'setting-item-description',
			});
		}

		// ── Stats ────────────────────────────────────────────────────────
		containerEl.createEl('h3', { text: 'Stats' });

		const deckId = this.plugin.getActiveDeckId();
		if (deckId) {
			const s = this.plugin.db.getStats(deckId);
			const p = (label: string, val: string | number) => {
				const row = containerEl.createDiv('anki-stat-row');
				row.createEl('span', { text: label + ': ', cls: 'anki-stat-label' });
				row.createEl('span', { text: String(val), cls: 'anki-stat-value' });
			};
			p('Total cards', s.total);
			p('Learned', s.learnedCount);
			p('New (unseen)', s.newCount);
			p('Due today', s.dueCount);
		}
	}
}
