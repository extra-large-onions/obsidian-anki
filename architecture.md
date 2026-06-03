# Obsidian Anki — Architecture

## Stack
- **Language**: TypeScript, compiled by esbuild via `pnpm build`
- **Framework**: Obsidian Plugin API (ItemView, Modal, Plugin, PluginSettingTab)
- **Storage**: JSON, persisted via Obsidian's `plugin.loadData()` / `plugin.saveData()` into `.obsidian/plugins/obsidian-anki/data.json`
- **LLM**: OpenRouter (user-supplied API key), plain `fetch`, no SDK

## Data shape (`data.json`)

```
PluginData
├── settings: AnkiSettings
│   ├── openrouterApiKey
│   ├── openrouterModel       (default: openai/gpt-4o-mini)
│   ├── newCardsPerDay        (default: 20)
│   ├── defaultDeckId
│   ├── dbInitialized         (seeded sample deck on first load)
│   ├── dailyNewCount         (resets each calendar day)
│   └── dailyNewDate          (YYYY-MM-DD)
└── db: AnkiDB
    └── decks: Deck[]
        ├── id, name, description, createdAt, updatedAt
        └── cards: WordCard[]
            ├── id, word, definition, pronunciation, partOfSpeech
            ├── examples: string[]
            ├── context?: { sentence, source }
            ├── tags: string[]
            ├── createdAt
            └── srs: SRSData
                ├── interval      (days)
                ├── repetition    (successful review count)
                ├── easeFactor    (SM-2 E-Factor, 1.3–3.0)
                ├── nextReview    (unix ms timestamp)
                ├── lastReview    (null = never reviewed / "new")
                └── history: ReviewRecord[]  { date, rating, interval }
```

## SRS algorithm (`src/srs.ts`)

SM-2 implemented in `applyRating(srs, rating)`:

| Rating | Label | Effect |
|--------|-------|--------|
| 0 | Again | interval=1d, repetition=0, easeFactor−=0.2 |
| 1 | Hard  | interval×=1.2, easeFactor−=0.15 |
| 2 | Good  | rep 0→1d, rep 1→6d, rep 2+→interval×easeFactor; rep++ |
| 3 | Easy  | rep 0→4d, rep 1→10d, rep 2+→interval×easeFactor×1.3; easeFactor+=0.15; rep++ |

- **New card**: `lastReview === null`
- **Due card**: `lastReview !== null && nextReview <= Date.now()`
- Daily queue: all due cards + up to `newCardsPerDay - dailyNewCount` new cards, interleaved 4 due : 1 new

## File map

```
src/
  types.ts              All interfaces and types (single source of truth)
  srs.ts                SM-2 algorithm, queue helpers
  db.ts                 AnkiDatabase class — in-memory operations + save callback
  llm.ts                LLMClient — OpenRouter fetch + analyzeSentence()
  data/
    sample-deck.ts      100 pre-built WordCards (seeded on first load)
  modals/
    add-word-modal.ts   Add a word manually (word, definition, context, examples, tags)
    analyze-modal.ts    Paste sentence → LLM breakdown → add words from results
  views/
    review-view.ts      Daily review ItemView (card front/back, rating buttons, stats)
  settings.ts           AnkiSettingTab (API key, model, cards/day, deck stats)
  main.ts               Plugin entry point — wires everything together
```

## Data flow

```
Obsidian startup
  └─ AnkiPlugin.onload()
       ├─ loadPluginData()          reads data.json → settings + storedDB
       ├─ new AnkiDatabase(storedDB, saveCallback)
       │    └─ saveCallback = () => saveData({ settings, db: storedDB })
       │         (storedDB is mutated in-place by AnkiDatabase; callback re-serialises it)
       ├─ [first run] addDeck(createSampleDeck())
       ├─ refreshLLM()              new LLMClient(apiKey, model)
       └─ registerView(ReviewView)

User clicks "Review"
  └─ openReview()
       └─ ReviewView.onOpen()
            ├─ buildQueue()         getDueCards() + getNewCards() → interleaved queue
            └─ render()             draws card front

User presses 1–4 or clicks rating button
  └─ ReviewView.rate(rating)
       ├─ applyRating(card.srs, rating) → new SRSData
       ├─ db.updateCard(deckId, updatedCard)   → mutates storedDB → triggers saveCallback
       ├─ if rating==0: push card to againQueue (shown again this session)
       ├─ if wasNew: settings.dailyNewCount++  → saveSettings()
       └─ nextCard() → render()

User clicks "Analyze"
  └─ AnalyzeModal.analyze()
       └─ llm.analyzeSentence(sentence)
            ├─ POST https://openrouter.ai/api/v1/chat/completions
            └─ returns SentenceAnalysis { grammar, tone, vocabulary[], summary }
       └─ renderAnalysis() — each word has an "Add" button → db.addCard()
```

## Key design decisions

- **Single `data.json`** — settings and deck data stored together; simple, no extra files, fine for JSON phase (SQLite migration later)
- **In-place mutation** — `AnkiDatabase` mutates the `AnkiDB` object passed to it; `getData()` in main always returns the live reference, so `saveCallback` never gets stale data
- **No React/Vue** — pure Obsidian DOM API (`createEl`, `createDiv`), keeps bundle small
- **Stateless LLM** — one-shot prompt per sentence, returns structured JSON; no conversation history needed
- **`dailyNewCount` in settings** — tracks new cards shown today; resets when `dailyNewDate !== todayKey()`

## Planned: SQLite migration
Replace `AnkiDB` JSON with a SQLite file via Obsidian's `FileSystemAdapter`. `AnkiDatabase` interface stays the same; only the persistence layer changes.
