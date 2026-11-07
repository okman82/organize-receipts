import { useState } from "react";
import { parseWon, won } from "../lib/format";

/** Amount field that shows thousands separators but edits as plain digits. */
export function WonInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="num"
      inputMode="numeric"
      value={draft ?? won(value)}
      placeholder="0"
      onFocus={() => setDraft(value == null ? "" : String(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onChange(parseWon(draft));
        setDraft(null);
      }}
    />
  );
}
