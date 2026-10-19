# 영수증 정리 (React PWA)

영수증을 찍으면 Claude가 날짜·가맹점·금액·품목을 읽어 표로 정리하고, 찍은 영수증 여러 장을 A4 PDF 한 파일로 모아 내려받는 웹앱입니다.

## 실행

```bash
npm install
cp .env.example .env   # GEMINI_API_KEY(무료) 또는 ANTHROPIC_API_KEY 입력
npm run dev            # http://localhost:5173 (같은 Wi-Fi의 폰에서는 Network 주소로 접속)
```

배포용: `npm run build && npm start` → `server/index.ts`가 `dist/`와 `/api/extract`를 함께 서비스합니다 (기본 포트 8787, `PORT`로 변경).

> PWA 설치(홈 화면 추가)와 오프라인 캐시는 HTTPS 또는 localhost에서만 동작합니다. 폰에서 LAN 주소(http)로 접속해도 촬영·PDF·엑셀은 그대로 쓸 수 있습니다.

## 폴더 · 자동 자르기

- 상단 폴더 버튼에서 "2026년 11월분"처럼 폴더를 만들고 고릅니다. 촬영·정리표·PDF·엑셀은 지금 고른 폴더 기준이고, 파일 이름에도 폴더 이름이 들어갑니다.
- 촬영하면 영수증 테두리를 찾아 반듯하게 잘라 줍니다. 영수증이 바탕보다 밝을 때(어두운 책상 위 등) 잘 찾고, 못 찾으면 사진 전체를 씁니다. 상세 화면의 "자르기"에서 모서리를 직접 맞출 수 있습니다.
- 글자 방향은 AI 인식 결과(`rotation`)로 판단해 자동으로 돌립니다.

## 개인정보 · 공유

- 사진, 정리표, PDF, 엑셀은 **서버에 저장하지 않습니다.** 사진과 정리 데이터는 브라우저의 IndexedDB(이 기기)에만 남고, PDF·엑셀은 브라우저에서 바로 만들어집니다.
- 서버(`/api/extract`)는 인식할 때만 사진을 메모리로 받아 AI(제미나이 또는 Claude)에 넘기고 결과 JSON만 돌려줍니다. 디스크에 쓰거나 로그로 남기지 않으며, 응답에는 `Cache-Control: no-store`를 붙입니다.
- **공유**: PDF·엑셀·사진을 휴대폰 공유 시트(카카오톡, 메일, 드라이브 등)로 바로 보냅니다(Web Share API). 공유를 지원하지 않는 브라우저에서는 저장 버튼만 보입니다. 공유는 HTTPS 또는 localhost에서만 동작합니다.
- 기기에서 지우려면 사진 탭의 "전체 삭제"를 누르세요.

## 구조

| 경로 | 역할 |
|---|---|
| `src/lib/image.ts` | 촬영 사진 EXIF 회전 보정, 긴 변 2000px JPEG로 축소, 자동 자르기 연결, 회전, 인쇄용 리샘플·흑백 |
| `src/lib/store.ts` | 폴더(예: 2026년 10월분)와 영수증을 IndexedDB에 저장 (새로고침해도 유지) |
| `src/lib/crop.ts` | 영수증 테두리 자동 찾기(밝기 임계값 + 볼록 껍질) · 원근 보정 자르기 |
| `src/lib/layout.ts` | PDF 배치 계산 — 자동 맞춤(열 너비에 맞춰 짧은 열부터 채움) / 칸 고정(페이지당 N장) |
| `src/lib/pdf.ts` | jsPDF로 A4 PDF 생성 (200dpi, 캡션: 번호·날짜·금액) |
| `src/lib/excel.ts` | SheetJS로 엑셀 생성 — 영수증 / 품목 / 분류별 요약(수식) 시트 |
| `src/lib/share.ts` | 공유 시트 열기(Web Share) / 기기에 저장 |
| `src/lib/validate.ts` | 합계 없음, 공급가+부가세≠합계, 품목 합≠합계, 중복 의심 표시 |
| `server/extract.ts` | `EXTRACT_PROVIDER`에 따라 인식 엔진 선택 |
| `server/gemini.ts` | 제미나이 API 호출 (JSON 스키마 응답 + zod 검증) |
| `server/claude.ts` | Claude API 호출 (구조화 출력으로 JSON 스키마 보장) |
| `shared/receipt.ts` | 인식 결과 스키마 (서버·화면 공용) |

## 인식 엔진

`.env`의 `EXTRACT_PROVIDER`로 고릅니다. 비워두면 `GEMINI_API_KEY`가 있을 때 제미나이, 없으면 Claude를 씁니다.

| 값 | 키 | 비용 | 참고 |
|---|---|---|---|
| `gemini` | `GEMINI_API_KEY` ([AI Studio](https://aistudio.google.com/apikey)에서 무료 발급) | 무료 한도 안에서 0원 | 기본 모델 `gemini-flash-latest`, `GEMINI_MODEL`로 변경. 무료 등급은 보낸 내용이 Google 제품 개선에 쓰일 수 있고, 분당·일일 한도가 있습니다 |
| `claude` | `ANTHROPIC_API_KEY` | 유료 (토큰 단위) | `server/claude.ts`의 `MODEL`이 `claude-opus-5-5`. 거절 시 서버 측 자동 대체(`fallbacks: "default"`) 사용. 비용을 낮추려면 `claude-sonnet-5-5`, `claude-haiku-5-5`(이 경우 `betas`/`fallbacks` 두 줄 삭제) |

`.env`를 바꾼 뒤에는 개발 서버를 다시 시작하세요.
