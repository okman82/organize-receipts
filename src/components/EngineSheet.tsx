import { useEffect, useState } from "react";
import { PROVIDERS, type Provider } from "../../shared/receipt";
import { testEngine } from "../lib/api";
import { useBackClose } from "../lib/backStack";
import { currentEngine, ENGINE_INFO, saveEngine } from "../lib/engine";

type Props = { onClose: () => void };
type Check = { state: "idle" } | { state: "checking" } | { state: "ok" } | { state: "fail"; message: string };

/** AI 엔진 설정: which AI reads the receipts, with the user's own key (kept on this device only). */
export function EngineSheet({ onClose }: Props) {
  const saved = currentEngine();
  const [provider, setProvider] = useState<Provider>(saved?.provider ?? "gemini");
  // Each engine keeps what was typed for it while switching back and forth.
  const [keys, setKeys] = useState<Partial<Record<Provider, string>>>(saved ? { [saved.provider]: saved.apiKey } : {});
  const [models, setModels] = useState<Partial<Record<Provider, string>>>(saved?.model ? { [saved.provider]: saved.model } : {});
  const [showKey, setShowKey] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });
  useBackClose(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const info = ENGINE_INFO[provider];
  // Pasting often brings spaces, line breaks or invisible zero-width characters along; drop them.
  const apiKey = (keys[provider] ?? "").replace(/[\s\u200b-\u200d\ufeff]/g, "");
  const engine = {
    provider,
    apiKey,
    ...(models[provider]?.trim() ? { model: models[provider]!.trim() } : {}),
  };

  const runCheck = async () => {
    setCheck({ state: "checking" });
    try {
      await testEngine(engine);
      setCheck({ state: "ok" });
    } catch (e) {
      setCheck({ state: "fail", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const save = () => {
    saveEngine(engine);
    onClose();
  };

  const clear = () => {
    if (!confirm("이 기기에 저장된 API 키를 지울까요?")) return;
    saveEngine(null);
    setKeys({});
    setCheck({ state: "idle" });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal engine-sheet" role="dialog" aria-modal aria-label="AI 엔진 설정" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>AI 엔진 설정</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        <div className="modal-body engine-body">
          <p className="hint">영수증을 읽을 AI를 고르고 본인의 API 키를 넣으세요. 이용료는 그 키의 계정에서 나갑니다.</p>

          <div className="engine-options" role="radiogroup" aria-label="AI 엔진">
            {PROVIDERS.map((p) => (
              <button
                key={p}
                role="radio"
                aria-checked={provider === p}
                className={provider === p ? "engine-option on" : "engine-option"}
                onClick={() => {
                  setProvider(p);
                  setCheck({ state: "idle" });
                }}
              >
                <span className="engine-name">{ENGINE_INFO[p].label}</span>
                <span className="engine-company">{ENGINE_INFO[p].company}</span>
              </button>
            ))}
          </div>

          <label className="field">
            <span>API 키</span>
            <div className="key-row">
              <input
                type={showKey ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                value={keys[provider] ?? ""}
                placeholder="키를 붙여 넣으세요"
                onChange={(e) => {
                  setKeys({ ...keys, [provider]: e.target.value });
                  setCheck({ state: "idle" });
                }}
              />
              <button type="button" className="btn small ghost" onClick={() => setShowKey(!showKey)}>
                {showKey ? "숨기기" : "보기"}
              </button>
            </div>
          </label>
          <p className="hint">
            발급:{" "}
            <a href={info.keyUrl} target="_blank" rel="noreferrer">
              {info.keyHint}
            </a>
          </p>

          <label className="field">
            <span>모델 (선택)</span>
            <input
              value={models[provider] ?? ""}
              placeholder={info.defaultModel}
              spellCheck={false}
              onChange={(e) => {
                setModels({ ...models, [provider]: e.target.value });
                setCheck({ state: "idle" });
              }}
            />
          </label>

          {info.note && <p className="hint warn">{info.note}</p>}

          <div className="engine-check">
            <button className="btn" disabled={!apiKey || check.state === "checking"} onClick={() => void runCheck()}>
              {check.state === "checking" ? "확인 중…" : "연결 확인"}
            </button>
            {check.state === "ok" && (
              <span className="check-ok">
                {/* Gemini is checked by listing models only, so a busy free tier can't fail a good key. */}
                {provider === "gemini" ? "✓ 키가 정상입니다" : "✓ 사진 인식까지 확인했습니다"}
              </span>
            )}
            {check.state === "fail" && <span className="check-fail">{check.message}</span>}
          </div>

          <p className="hint">
            키는 <strong>이 기기에만</strong> 저장됩니다. 인식할 때마다 사진과 함께 서버를 거쳐 AI 회사로 전달되며, 서버에는 저장하거나
            기록하지 않습니다.
          </p>
        </div>

        <footer className="modal-foot">
          {saved && (
            <button className="btn ghost danger" onClick={clear}>
              키 지우기
            </button>
          )}
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={!apiKey} onClick={save}>
            저장
          </button>
        </footer>
      </div>
    </div>
  );
}
