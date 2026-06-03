import { SentenceAnalysis } from './types';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

interface ORMessage {
	role: 'user' | 'assistant' | 'system';
	content: string;
}

interface ORResponse {
	choices: Array<{ message: { content: string } }>;
	error?: { message: string };
}

export class LLMClient {
	constructor(
		private apiKey: string,
		private model: string
	) {}

	async chat(messages: ORMessage[]): Promise<string> {
		if (!this.apiKey) throw new Error('No OpenRouter API key configured. Add it in Settings.');

		const res = await fetch(OPENROUTER_URL, {
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${this.apiKey}`,
				'Content-Type': 'application/json',
				'HTTP-Referer': 'obsidian://anki-plugin',
				'X-Title': 'Obsidian Anki',
			},
			body: JSON.stringify({ model: this.model, messages }),
		});

		const data = await res.json() as ORResponse;
		if (!res.ok) throw new Error(data.error?.message ?? `HTTP ${res.status}`);
		const choice = data.choices[0];
		if (!choice) throw new Error('Empty response from API');
		return choice.message.content;
	}

	async analyzeSentence(sentence: string): Promise<SentenceAnalysis> {
		const prompt = `Analyze the sentence below for an English language learner.
Return ONLY a valid JSON object — no markdown, no extra text.

Schema:
{
  "original": string,
  "grammar": string (one sentence describing grammatical structure),
  "tone": string (e.g. "formal", "colloquial", "dramatic"),
  "vocabulary": [
    {
      "word": string,
      "definition": string (concise),
      "partOfSpeech": string,
      "example": string (new example sentence),
      "difficulty": "easy" | "medium" | "hard"
    }
  ],
  "summary": string (2-3 sentences: what the sentence means and what makes it interesting)
}

Rules:
- vocabulary: 3–8 words, focusing on intermediate-to-advanced ones worth learning
- difficulty: "easy" = common word, "medium" = less common, "hard" = rare/literary

Sentence: "${sentence.replace(/"/g, '\\"')}"`;

		const raw = await this.chat([{ role: 'user', content: prompt }]);
		const cleaned = raw.replace(/^```(?:json)?\n?/m, '').replace(/\n?```$/m, '').trim();

		try {
			return JSON.parse(cleaned) as SentenceAnalysis;
		} catch {
			throw new Error('Could not parse LLM response. Check your API key and model.');
		}
	}
}
