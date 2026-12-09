// Browser-direct LLM calls. Keys never leave the browser except to the chosen provider.
export const PROVIDERS = {
  openai:    { label: 'OpenAI',    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1-mini'], needsKey: true },
  anthropic: { label: 'Anthropic', models: ['claude-sonnet-4-5', 'claude-haiku-4-5'], needsKey: true },
  gemini:    { label: 'Google Gemini', models: ['gemini-2.0-flash', 'gemini-1.5-pro'], needsKey: true },
  ollama:    { label: 'Ollama (local)', models: ['llama3.1', 'qwen2.5', 'mistral'], needsKey: false },
};

async function post(url, headers, body, signal) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  if (!res.ok) {
    const err = new Error(`${res.status}: ${(await res.text()).slice(0, 300)}`); err.status = res.status; throw err;
  }
  return res.json();
}

/** @returns {Promise<string>} raw model text */
export async function complete({ provider, model, apiKey, system, user, temperature = 0.7, ollamaUrl = 'http://localhost:11434', signal }) {
  switch (provider) {
    case 'openai': {
      const j = await post('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${apiKey}` },
        { model, temperature, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, signal);
      return j.choices[0].message.content;
    }
    case 'anthropic': {
      const j = await post('https://api.anthropic.com/v1/messages',
        { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        { model, max_tokens: 2048, temperature, system, messages: [{ role: 'user', content: user }] }, signal);
      return j.content.map((c) => c.text || '').join('');
    }
    case 'gemini': {
      const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': apiKey },
        { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature } }, signal);
      return (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    }
    case 'ollama': {
      const j = await post(`${ollamaUrl.replace(/\/$/, '')}/api/chat`, {},
        { model, stream: false, options: { temperature }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, signal);
      return j.message?.content || '';
    }
    default: throw new Error(`Unknown provider ${provider}`);
  }
}
