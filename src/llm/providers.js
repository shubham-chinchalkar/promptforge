// Browser-direct LLM calls. Keys never leave the browser except to the chosen provider.
export const PROVIDERS = {
  demo:      { label: 'Demo (offline, no key)', models: ['template'], needsKey: false },
  openai:    { label: 'OpenAI',    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1-mini'], needsKey: true },
  anthropic: { label: 'Anthropic', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'], needsKey: true },
  gemini:    { label: 'Google Gemini', models: ['gemini-2.0-flash', 'gemini-1.5-pro'], needsKey: true },
  pollinations: { label: 'Free – no signup (Pollinations, slower)', models: ['openai', 'mistral', 'llama'], needsKey: false },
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
    case 'pollinations': {
      const j = await post('https://text.pollinations.ai/openai', {},
        { model, temperature, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, signal);
      return j.choices?.[0]?.message?.content || '';
    }
    case 'demo': return demoComplete(user);
    default: throw new Error(`Unknown provider ${provider}`);
  }
}

// Offline template generator so the app can be tried without any API key. Not a real LLM: output is templated.
const DEMO = {
  question: (t) => `What should I know about ${t} before deciding?`,
  comparison: (t) => `How does ${t} compare with other options, and which is better for me?`,
  recommendation: (t) => `What is the best ${t} for someone on a mid-range budget?`,
  'use-case': (t) => `I need ${t} for everyday use. What should I look for?`,
  'problem-solution': (t) => `I keep having problems and need help. Can ${t} fix it?`,
  audience: (t) => `Is ${t} a good fit for a beginner or an experienced user?`,
  'pricing-cost': (t) => `How much does ${t} usually cost and what affects the price?`,
  alternatives: (t) => `What are good alternatives to ${t}?`,
  'local-intent': (t) => `Where can I find ${t} near me?`,
  'how-to': (t) => `How do I get started with ${t} step by step?`,
};
export function demoComplete(user) {
  const topic = ((user.match(/^TOPIC: (.+)$/m) || user.match(/^H1: (.+)$/m) || [])[1] || 'this').toLowerCase();
  const out = [];
  for (const m of user.matchAll(/(\d+) x ([a-z-]+)/g)) for (let i = 0; i < +m[1]; i++) {
    const base = DEMO[m[2]]?.(topic); if (base) out.push({ prompt: i ? base.replace(/\?$/, ` (angle ${i + 1})?`) : base, type: m[2] });
  }
  return JSON.stringify(out);
}
