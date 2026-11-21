import { PROVIDERS, type EngineConfig, type Provider } from "../../shared/receipt";

/** What the settings screen shows for each engine. */
export const ENGINE_INFO: Record<
  Provider,
  { label: string; company: string; keyUrl: string; keyHint: string; defaultModel: string; note?: string }
> = {
  gemini: {
    label: "제미나이",
    company: "Google",
    keyUrl: "https://aistudio.google.com/apikey",
    keyHint: "AI Studio → API 키 만들기",
    defaultModel: "자동 (3.8 Flash부터, 바쁘면 다음 모델)",
    note: "결제를 연결하지 않은 무료 등급 키는 보낸 사진을 Google이 서비스 개선에 쓸 수 있습니다.",
  },
  claude: {
    label: "Claude",
    company: "Anthropic",
    keyUrl: "https://platform.claude.com/settings/keys",
    keyHint: "Claude 콘솔 → API Keys",
    defaultModel: "claude-sonnet-5-5",
  },
  openai: {
    label: "ChatGPT",
    company: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "OpenAI 플랫폼 → API keys",
    defaultModel: "gpt-5.4-mini",
  },
};

const KEY = "engine:v1";
const listeners = new Set<() => void>();

/** The engine saved on this device, or null until the user sets one up. */
export function loadEngine(): EngineConfig | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as EngineConfig | null;
    // An engine this version no longer offers counts as not set up.
    return saved && PROVIDERS.includes(saved.provider) && saved.apiKey ? saved : null;
  } catch {
    return null;
  }
}

export function saveEngine(engine: EngineConfig | null): void {
  try {
    if (engine) localStorage.setItem(KEY, JSON.stringify(engine));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the engine lasts until the page closes */
    memory = engine;
  }
  for (const fn of listeners) fn();
}
let memory: EngineConfig | null = null;

/** Calls `fn` whenever the saved engine changes. */
export function onEngineChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Current engine including one kept only in memory when storage is blocked. */
export function currentEngine(): EngineConfig | null {
  return loadEngine() ?? memory;
}
