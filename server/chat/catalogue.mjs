// Credits-mode model catalogue (chat-contract.md GET models, CHS-081). Prices are the upstream list prices in USD per
// million tokens (input, output), an assumption to revisit with the house key's real price sheet. Ids are OpenRouter ids,
// so an OpenRouter house key (SOLV_CHAT_UPSTREAM_PROVIDER=openrouter) takes them as they are.
// 1 credit = Rp100; a reply costs its token price x IDR rate x (1 + margin), rounded up to whole credits.
export const MARGIN = 0.35;
export const IDR_PER_CREDIT = 100;
export const DEFAULT_IDR_PER_USD = 16000;
export const HOLD_OUT_TOKENS = 2048; // the most a column may write; the hold covers it, the settle charges what was used

export const MODELS = [
  { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3', vendor: 'DeepSeek', tier: 'standard', vision: false, price: [0.27, 1.10] },
  { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', vendor: 'Google', tier: 'standard', vision: true, price: [0.30, 2.50] },
  { id: 'openai/gpt-4.1-mini', name: 'GPT-4.1 mini', vendor: 'OpenAI', tier: 'standard', vision: true, price: [0.40, 1.60] },
  { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5', vendor: 'Anthropic', tier: 'standard', vision: true, price: [1, 5] },
  { id: 'openai/gpt-5', name: 'GPT-5', vendor: 'OpenAI', tier: 'premium', vision: true, price: [1.25, 10] },
  { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro', vendor: 'Google', tier: 'premium', vision: true, price: [1.25, 10] },
  { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5', vendor: 'Anthropic', tier: 'premium', vision: true, price: [3, 15] },
  { id: 'anthropic/claude-opus-5.5', name: 'Claude Opus 5.5', vendor: 'Anthropic', tier: 'premium', vision: true, price: [5, 25] },
];
// Auto: Standard on Free (CHS-081); Claude Sonnet 5.5 on Plus and Pro. Opus 5.5 stays selectable.
export const AUTO = { free: 'deepseek/deepseek-chat', plus: 'anthropic/claude-sonnet-5.5', pro: 'anthropic/claude-sonnet-5.5' };
// Catalogue id -> Anthropic API model id, used only when the house key is the Anthropic provider (upstream.mjs). OpenRouter takes the ids as they are.
export const ANTHROPIC_IDS = { 'anthropic/claude-haiku-4.5': 'claude-haiku-4-5', 'anthropic/claude-sonnet-5.5': 'claude-sonnet-5-5', 'anthropic/claude-opus-5.5': 'claude-opus-5-5' };

export const modelById = (id) => MODELS.find(m => m.id === id) || null;
/** Cost bar 1..3 from the mean of the input and output price. */
export const costBar = (m) => { const mean = (m.price[0] + m.price[1]) / 2; return mean < 2 ? 1 : mean < 10 ? 2 : 3; };

/** Whole credits for a reply (at least 1 when any token was used). */
export function creditsFor(m, inTok, outTok, idrPerUsd = DEFAULT_IDR_PER_USD) {
  const usd = (Math.max(0, inTok) * m.price[0] + Math.max(0, outTok) * m.price[1]) / 1e6;
  return usd > 0 ? Math.ceil(usd * idrPerUsd * (1 + MARGIN) / IDR_PER_CREDIT - 1e-9) : 0;
}
/** Token estimate for text the provider did not count: 4 characters a token, rounded up. */
export const tokensOf = (s) => Math.ceil(String(s || '').length / 4);
export const promptTokens = (messages) => messages.reduce((n, x) => n + tokensOf(x && x.content) + 4, 0);
/** Credits reserved before a column runs: the prompt plus the longest reply it may write. */
export const holdFor = (m, messages, idrPerUsd) => Math.max(1, creditsFor(m, promptTokens(messages), HOLD_OUT_TOKENS, idrPerUsd));

/** GET models?mode=credits for a plan: Standard models only on Free (premium ones locked). */
export const creditModels = (plan) => MODELS.map(m => ({ id: m.id, name: m.name, vendor: m.vendor, tier: m.tier, vision: m.vision, cost: costBar(m), locked: plan === 'free' && m.tier !== 'standard' }));
