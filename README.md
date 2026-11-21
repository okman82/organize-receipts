<p align="center">
  <img src="public/icon-512.png" width="96" alt="영수증 정리 아이콘">
</p>

<h1 align="center">영수증 정리</h1>

<p align="center">
  영수증을 찍으면 날짜·가맹점·금액을 정리하고, 지출결의서 엑셀과 영수증 PDF를 한 번에 만들어 주는 앱
</p>

<p align="center">
  <a href="https://organize-receipts.vercel.app">웹으로 열기</a> ·
  <a href="https://organize-receipts.vercel.app/download/organize-receipts.apk">안드로이드 앱 받기 (APK)</a>
</p>

---

## 주요 기능

| | |
|---|---|
| **찍으면 자동 정리** | 영수증을 찍거나 갤러리에서 고르면 AI(제미나이·Claude·ChatGPT 중 선택)가 날짜·시각·가맹점·사업자번호·결제수단·공급가액·부가세·합계·품목을 읽습니다. 연속 촬영도 됩니다. |
| **영수증만 반듯하게** | AI가 사진 속 영수증의 네 꼭짓점과 글자 방향을 찾아 그 부분만 잘라 바로 세웁니다. 상세 화면에서 모서리를 직접 맞출 수도 있습니다. |
| **월별 폴더** | "2026년 11월분"처럼 폴더를 나눠 모읍니다. 여러 장을 골라 다른 폴더로 한 번에 옮길 수 있습니다. |
| **지출결의서 엑셀** | 첫 시트가 회사 양식 순서(계정과목 · 일자 · 영수증상 상호 · 금액(원) · 내역)로 나옵니다. 계정과목별 요약, 영수증·품목 시트도 함께 들어갑니다. |
| **영수증 PDF** | 여러 장을 A4에 자동 배치하고 번호·날짜·금액을 붙입니다. 날짜·가맹점·금액만 담은 정리표 PDF도 있습니다. |
| **확인 필요 표시** | 합계 누락, 공급가+부가세≠합계, 중복 의심, 참석 인원·거래처명·차량번호 누락을 목록에 표시합니다. |
| **실패해도 다시** | 인식에 실패하면 자동으로 다시 보내고(3번 즉시, 이후 1·2·5·10·30분), 인터넷이 끊기면 연결될 때 보냅니다. 앱을 닫아도 다음에 이어서 처리합니다. |
| **저장 · 공유** | 파일을 기기에 저장하거나 카카오톡·메일로 바로 공유합니다. 안드로이드 앱에서는 엑셀 파일도 공유할 수 있습니다. |

## 지출결의서 규칙

영수증 상세 화면의 **지출결의** 칸에서 사진으로는 알 수 없는 내용을 고르면 계정과목이 자동으로 정해집니다.

| 상황 | 계정과목 |
|---|---|
| 거래처와 식사 (외부인 1명 이상, "거래처 동석") | 접대비 |
| 내부 직원 식사 | 복리후생비 |
| 출장 관련 비용 (식비·숙박비 등 포함, "출장") | 여비교통비 |
| 법인차량 (유류비·주차비 등) | 차량유지비 |
| 개인차량 | 여비교통비 |
| 통신 / 사무용품 | 통신비 / 소모품비 |

- **영수증별로 한 줄**씩 적고, 날짜별로 금액을 합치지 않습니다.
- **하이패스**는 총 이용 건수와 합계 금액으로 한 줄에 묶습니다.
- 식사·음료비는 **참석 인원**을 "옥ㅇㅇ 외 3명"처럼 적습니다. 대표자 이름은 다음 영수증에 미리 채워집니다.
- 접대비는 **거래처명**, 유류비·주차비는 **차량번호**를 적고, 주차비에는 목적지도 적습니다. 차량번호는 법인/개인 차량별로 기억합니다.
- 계정과목은 직접 골라 바꿀 수도 있습니다.

## 개인정보

- 사진, 정리한 내용, 만든 PDF·엑셀은 **휴대폰(브라우저 IndexedDB) 안에만** 저장됩니다. 파일은 기기에서 바로 만들어집니다.
- 서버는 인식할 때만 사진을 메모리로 받아 AI에 넘기고 결과만 돌려줍니다. 디스크나 로그에 남기지 않고, 응답에는 `Cache-Control: no-store`를 붙입니다.
- AI 키는 사용자가 넣은 본인 키이며 그 기기에만 저장됩니다. 제미나이 **무료 등급** 키는 보낸 사진을 Google이 서비스 개선에 쓸 수 있습니다.

---

## 개발

### 로컬 실행

```bash
npm install
cp .env.example .env   # GEMINI_API_KEY 입력 (https://aistudio.google.com/apikey 에서 무료 발급)
npm run dev            # http://localhost:5173
```

- 같은 Wi-Fi의 폰에서는 화면에 나오는 Network 주소(http)로 접속합니다. 다만 공유, PWA 설치, 오프라인 캐시는 HTTPS나 localhost에서만 동작합니다.
- `npm run build && npm start`를 실행하면 `server/index.ts`가 `dist/`와 `/api/extract`를 함께 서비스합니다. 기본 포트는 8787이고 `PORT`로 바꿀 수 있습니다.

### AI 엔진 (사용자 키)

앱의 **⚙ AI 엔진 설정**에서 엔진을 고르고 **본인 API 키**를 넣어야 인식합니다. 키는 그 기기에만 저장되고, 인식할 때마다 사진과 함께 서버를 거쳐 AI 회사로 전달됩니다. 서버는 키를 저장하거나 기록하지 않으며, 배포된 서버는 자체 키를 쓰지 않습니다(`USER_KEYS_ONLY`).

| 엔진 | 키 발급 | 기본 모델 | 비고 |
|---|---|---|---|
| 제미나이 | [AI Studio](https://aistudio.google.com/apikey) | 3.8 Flash → 3.5/3.1 Flash-Lite → 3.6/3.5 Flash 자동 전환 | 모델당 18초·전체 55초 안에서 다음 모델로 넘어갑니다. 바쁨(503)·무응답 모델은 60초, 한도 초과(429)는 10분, 막힌 모델(404)은 하루 건너뜁니다 |
| Claude | [Claude 콘솔](https://platform.claude.com/settings/keys) | `claude-sonnet-5-5` | 구조화 출력 사용 |
| ChatGPT | [OpenAI 플랫폼](https://platform.openai.com/api-keys) | `gpt-5.4-mini` | Chat Completions + JSON 스키마 |

모델은 설정에서 바꿀 수 있습니다. "연결 확인"은 제미나이면 모델 목록만 불러 키를 확인하고(약 1초, 무료 등급 혼잡과 무관), Claude·ChatGPT는 그린 테스트 영수증 한 장을 실제로 인식해 봅니다. 실패하면 AI 회사의 원래 오류 문구(키는 가림)를 함께 보여 줍니다.

로컬 개발에서는 앱에 키를 넣지 않으면 `.env`의 키(`EXTRACT_PROVIDER`, `GEMINI_API_KEY` 등)를 씁니다.

### 배포 (Vercel)

**GitHub `main`에 push하면 Vercel이 자동으로 배포합니다.** 사이트: https://organize-receipts.vercel.app

- 화면은 `dist/`(`npm run build`), 인식 서버는 `api/extract.ts`·`api/info.ts`(Vercel 함수, 서울 리전 `icn1`, 최대 60초)입니다. 설정은 `vercel.json`.
- 사용자가 각자 AI 키를 넣는 방식이라 Vercel에 등록할 API 키가 없습니다(`USER_KEYS_ONLY`).
- Vercel의 Node 실행 환경은 확장자 없는 import를 찾지 못하므로 `server/`·`shared/`의 상대 경로 import에는 `.js`를 붙입니다.
- 안드로이드 앱(`https://localhost`)이 부를 수 있도록 함수에 CORS를 붙입니다(`server/cors.ts`).

> 예전 Firebase(organize-receipts.web.app) 설정(`firebase.json`, `server/firebase.ts`, `functions/`)은 남아 있지만 더 이상 배포하지 않습니다.

### 안드로이드 앱 (Capacitor)

안드로이드 크롬은 웹사이트에서 엑셀 파일 공유를 막습니다. 그래서 같은 코드를 앱으로 포장해 안드로이드 자체 공유를 씁니다. 앱은 인식 서버로 `https://organize-receipts.vercel.app/api/*`를 부르고, 서버는 앱 주소(`https://localhost`, `capacitor://localhost`)만 CORS로 허용합니다.

```bash
npm run build
npx cap sync android
cd android
JAVA_HOME=~/.jdks/jdk-21.0.12.1+1 ./gradlew assembleDebug
# 결과: android/app/build/outputs/apk/debug/app-debug.apk
```

- **JDK 21**이 필요합니다. Android Studio에 들어 있는 JDK 25는 이 Gradle 버전과 맞지 않습니다.
- 프로젝트 경로에 한글이 있으면 Gradle 빌드가 실패합니다. `C:\dev\…`처럼 영문 경로로 복사해서 빌드하세요.
- 만든 APK는 `public/download/organize-receipts.apk`에 두고 **git에 함께 올립니다.** 웹의 "앱 받기"는 각 사이트의 `/download/organize-receipts.apk`(예: https://organize-receipts.vercel.app/download/organize-receipts.apk)로 받습니다. 저장소가 비공개라 GitHub 주소로는 다른 사람이 받을 수 없습니다.
- AI가 준 영수증 꼭짓점은 사진 속 종이 테두리에 맞춰 보정한 뒤 자릅니다(`refineQuad`). Claude·ChatGPT처럼 위치를 대략적으로만 주는 엔진에서도 영수증이 잘리지 않게 하기 위해서입니다.
- 앱 아이콘은 `public/icon*.png`, `assets/`, `android/app/src/main/res/mipmap-*`에 이미 만들어져 있습니다.

### 구조

| 경로 | 역할 |
|---|---|
| `src/App.tsx` | 화면 구성, 촬영·인식 큐, 자동 재시도 |
| `src/components/Ledger.tsx` | 장부형 메인 화면 (폴더 합계, 날짜별 목록, 여러 장 선택·폴더 이동) |
| `src/components/ReceiptDetail.tsx` | 영수증 상세·수정, 자르기·회전·다시 인식 |
| `src/components/ExpenseFields.tsx` | 지출결의 입력 (거래처 동석·출장·차량, 참석자, 거래처명, 차량번호) |
| `src/components/ExportSheet.tsx` | 엑셀·PDF 내보내기 화면 |
| `src/lib/expense.ts` | 계정과목 규칙, 참석자 표기, 하이패스 판별, 지출결의서 누락 검사 |
| `src/lib/excel.ts` | SheetJS 엑셀 생성 (지출결의서, 계정과목별 요약, 영수증, 품목, 분류별 요약) |
| `src/lib/pdf.ts` · `layout.ts` | 영수증 A4 PDF 생성과 배치 계산 |
| `src/lib/sheetPdf.ts` | 정리표 PDF (한글을 캔버스로 그려 넣음) |
| `src/lib/store.ts` | 폴더와 영수증을 IndexedDB에 저장 |
| `src/lib/image.ts` · `crop.ts` | 사진 축소·회전, AI 꼭짓점으로 원근 보정 자르기 |
| `src/lib/api.ts` | 인식 요청과 재시도 |
| `src/lib/share.ts` | 공유(Web Share / 안드로이드 Share), 기기 저장 |
| `src/lib/backStack.ts` | 뒤로가기 버튼이 앱을 나가지 않고 창부터 닫도록 처리 |
| `src/lib/validate.ts` | 확인 필요 항목 검사 |
| `server/gemini.ts` | 제미나이 호출 (JSON 스키마 응답, zod 검증, 모델 자동 전환) |
| `server/claude.ts` | Claude 호출 (구조화 출력) |
| `server/openai.ts` | OpenAI(ChatGPT) 호출 |
| `server/extract.ts` | 요청의 엔진·키로 호출 엔진 선택, 오류 메시지 변환 |
| `src/components/EngineSheet.tsx` · `src/lib/engine.ts` | AI 엔진 설정 화면, 기기 저장 |
| `server/prompt.ts` | 인식 지시문 |
| `server/firebase.ts` | Cloud Functions 진입점 (CORS) |
| `server/index.ts` | 로컬·자체 서버 진입점 |
| `shared/receipt.ts` | 인식 결과 스키마 (서버·화면 공용) |

### 기술 스택

React 19 · Vite · TypeScript · vite-plugin-pwa · idb-keyval · jsPDF · SheetJS · zod · @google/genai · Capacitor 8 · Firebase Hosting / Cloud Functions

---

만든 사람: 옥경만 · [ogasa@naver.com](mailto:ogasa@naver.com)
