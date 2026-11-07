const AUTHOR = "옥경만";
const EMAIL = "ogasa@naver.com";

export function Credit() {
  return (
    <footer className="credit">
      만든 사람 {AUTHOR} · <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
    </footer>
  );
}
