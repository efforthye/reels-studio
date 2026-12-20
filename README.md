# reels-studio

9:16 세로형 인스타그램 릴스를 **JSON 스크립트 하나로** 만드는 모듈형 영상 생성기입니다.
[Remotion](https://www.remotion.dev/) + TypeScript 기반이며, 템플릿을 플러그인처럼 추가할 수 있고
인스타그램 **Trial Reels**(`trial_params`) 게시 페이로드까지 미리 확인할 수 있습니다.

- 🎬 **Template #1 — `in-this-town`**: 블록 3D 마을 + 이장님 캐릭터 ("이 마을 이장님은~") — 고양이 이장님(`"hat": "cat"`) 포함
- 📰 **Template #2 — `ai-news`**: 뉴스·스펙 분석용 키네틱 카드 (헤드라인 단어 등장, 불릿, 스탯, 진행 바)
- 🎛️ **Template #3 — `pov-studio`**: 블록 책상룸(아바타·모니터·네온 블록) + 다크 NLE 멀티트랙 에디터 배경 + 중앙 POV 오버레이·댓글 유도 CTA 필
- 🖥️ **실시간 Studio Web UI (`npm run studio`)**: 100% 한국어 3단계 화면 — **`1. 아이디어 입력 → 2. 생성해서 보기 → 3. 영상 저장 / 로블록스 내보내기`** + 멀티트랙 타임라인 + 접어 두는 `고급 설정 (대본 코드)` + 장면 인스펙터
- ✨ **AI 한 줄 생성기 (v3)**: Studio 상단에 한 줄 아이디어(`이 마을 이장님이 헬창임`)만 입력하면 템플릿 공식에 맞는 5장면 `ReelScript` JSON을 생성해 라이브 플레이어·5트랙 타임라인에 바로 로드 (API 키 있으면 실제 LLM, 없으면 0ms 로컬 초안 + Claude Code 프롬프트 복사)
- 🧊 **화사한 3D 디오라마 렌더러 (v4, `"renderer": "three3d"`)**: `three.js`로 그리는 파스텔 3D 마을 — 빨강·흰색 줄무늬 마켓 부스, 광택 플라스틱 블록, 귀여운 블록 캐릭터(모자·고양이 귀·표정·손 흔들기), 부드러운 그림자, 원근 카메라 팬·돌리, 굵은 검정 테두리 흰색 한글 자막. WebGL이 없으면 자동으로 2D(SVG)로 대체
- 🤖 **로블록스 스튜디오 내보내기 (v4, `"renderer": "roblox-studio"`)**: 어떤 `ReelScript`든 바로 실행되는 **Luau 스크립트**(`out/<slug>.roblox.luau`) + **Claude Code + Roblox Studio MCP 프롬프트**로 변환. Studio UI에서 원클릭 다운로드·복사
- 🎙️ **Fish Audio TTS (v4)**: 바이럴 "로블록스 톤" 레시피(`Fish Audio – In this town Roblox`) 어댑터 — `--dry-run` 기본, `--execute` + 키가 있을 때만 과금 (`s3-pro-free` $0 테스트 / `s3-pro` 300자 한국어 릴스 약 $0.013)
- 🧩 **공용 코어**: 스키마 + 런타임 검증기, 타임라인, 자막 바, 훅 배너, CTA 배너, 세이프존 가이드
- 🆓 **기본은 전부 무료**: 기본 렌더는 API 키가 필요 없습니다. 유료 AI 성우(Typecast·ElevenLabs)와
  AI 영상 컷(Kling·Runway·Veo)은 **선택 옵션**으로만 붙습니다 → [옵션 프로바이더](#옵션-프로바이더유료-ai-성우영상-컷)
- 🌐 **완전한 원본 코드**: MIT 라이선스, 외부 이미지/폰트/영상 에셋 없이 SVG·CSS로만 그립니다.

---

## 30초 빠른 시작 — 한 줄로 릴스 만들기

```bash
npm install
npm run studio   # → http://127.0.0.1:5173
```

1. Studio 왼쪽 맨 위 **`1. 아이디어 입력`** 박스에 아이디어를 한 줄 입력합니다.
   예: `이 마을 이장님이 헬창임`, `GPT-6.3 Astra 가려진 글씨 맞히기 팩트체크`, `POV: AI로 매일 릴스 공장 돌리기`
2. 템플릿 필(`이장님 밈` / `AI 뉴스` / `POV 스튜디오`)을 고르고 **`2. 생성해서 보기`** 클릭 →
   검증을 통과한 JSON이 편집기·라이브 `@remotion/player`·5트랙 타임라인에 바로 로드되고 0프레임부터 재생됩니다.
3. 생성 방식은 자동입니다:
   - **API 키 있음** (`.env` 또는 환경변수에 `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` 중 하나) → 실제 LLM이 주제에 맞는 대본을 생성 (`OpenAI 연결됨` / `Claude API 연결됨` / `Gemini 연결됨` 배지).
   - **키 없음** → 0ms **로컬 초안 모드**로 즉시 5장면 초안 생성. 이때 **`클로드 프롬프트 복사`** 를 눌러 Claude Code 구독 터미널에 그대로 붙여넣으면 추가 API 비용 없이 진짜 AI 대본을 받을 수 있습니다.
4. 마음에 들면 JSON을 저장하고 내보냅니다:
   ```bash
   node scripts/generate-script.mjs --template in-this-town --topic "이 마을 이장님이 헬창임" --out out/my-reel.json
   node scripts/validate-script.mjs out/my-reel.json
   node scripts/render.mjs out/my-reel.json                 # MP4 렌더
   node scripts/generate-tts.mjs --execute out/my-reel.json # (선택) 무료 edge-tts 나레이션
   node scripts/publish-trial-reel.mjs --dry-run out/my-reel.json # (선택) Trial Reels 페이로드 확인
   ```

API 키 없이 CLI로도 바로 생성할 수 있습니다:
```bash
node scripts/generate-script.mjs --topic "이 마을 이장님이 헬창임" --provider local --dry-run
```

---

## 템플릿 미리보기

| 템플릿 | 설명 | 샘플 스크립트 |
| --- | --- | --- |
| `in-this-town` | 아이소메트릭 블록 마을, 블록 캐릭터(시장·주민·아이), 낮/노을/밤, 비/눈, 말풍선, 떠다니는 소품, 카메라 포커스(wide·hall·bakery·plaza·tower), `"hat": "cat"` 고양이 이장님 | `examples/in-this-town-mayor.json` (고양이 이장님), `examples/in-this-town-boss.json` (팀장님 이장님) |
| `ai-news` | 다크 그리드 배경, 키네틱 헤드라인(단어별 등장 + 하이라이트 밑줄), 불릿 카드, 스탯, 장면별 진행 바 | `examples/ai-news-sample.json` |
| `pov-studio` | 블록/isometric 책상룸(후디 아바타·글로우 모니터·창문·스탠드·네온 큐브), 다크 NLE 에디터 크롬 + 5트랙 타임라인·글로우 플레이헤드, 중앙 POV 오버레이, 댓글 유도 CTA 필 | `examples/pov-studio-sample.json` |

> **`in-this-town` 밈 공식**: ① 이장님 임명(우리 집 고양이/팀장님) → ② 사소한 버릇이 마을 규칙이 됨(새벽 5시 강제 기상, 비닐봉지 소리 = 부엌 집합) → ③ 반전(이장님만 다시 잠 / 이장님만 칼퇴). 모든 예시는 100% 오리지널 대본입니다.
>
> `in-this-town`은 스크립트의 **`"renderer"`** 값으로 그리는 방식을 고릅니다 (장면 스키마 `TownScene`은 그대로).
> - `"three3d"` *(v4, 새 예시 기본값)* — `three.js` 실사 3D 파스텔 디오라마. 빨강·흰색 줄무늬 부스, 광택 블록, 블록 캐릭터, 그림자, 카메라 팬·돌리, 굵은 검정 테두리 자막.
> - `"svg"` *(기본·하위 호환)* — GPU/WebGL 없이 가벼운 2.5D 아이소메트릭 SVG.
> - `"roblox-studio"` — 3D 미리보기 + **로블록스 스튜디오 Luau 내보내기** 모드.
>
> v4 3D 렌더러는 `@remotion/three` 대신 `three`의 `WebGLRenderer`를 `useCurrentFrame()`에 맞춰 직접 그려 React 19 / Remotion 4와 충돌 없이 동작하고, WebGL 컨텍스트가 없으면 2D(SVG)로 자동 대체합니다.
>
> `pov-studio`도 같은 원칙으로, 책상룸과 NLE 타임라인을 전부 SVG·CSS로 그립니다(외부 에셋 없음).

---

## 요구사항

- **Node.js 24 이상** (스크립트가 Node의 네이티브 TypeScript 타입 스트리핑으로 `src/core/*.ts`를 직접 import합니다)
- npm
- 별도 ffmpeg 설치 불필요 (Remotion 내장)
- Remotion이 첫 실행 시 Chrome Headless Shell을 자동 다운로드합니다 (Linux에서 `libnss3`/`libnspr4`가 없다면 설치 필요)

## 빠른 시작

```bash
git clone https://github.com/efforthye/reels-studio.git
cd reels-studio
npm install

npm run studio         # 실시간 Studio Web UI (Vite + @remotion/player, http://127.0.0.1:5173)
npm run build:studio   # Studio UI 프로덕션 빌드 → studio-dist/
npm run dev            # Remotion Studio에서 세 템플릿 미리보기/편집
npm run validate       # examples/ 스크립트 검증
npm run type-check     # tsc --noEmit + studio/ 타입 체크
```

### 샘플 렌더 명령

```bash
# MP4 렌더 (스크립트의 template 필드로 컴포지션 자동 선택)
node scripts/render.mjs examples/in-this-town-mayor.json
node scripts/render.mjs examples/pov-studio-sample.json
node scripts/render.mjs examples/ai-news-sample.json

# 정지 프레임 PNG (빠른 미리보기)
node scripts/render.mjs examples/pov-studio-sample.json --still --frame=120 --out=out/pov.png
node scripts/render.mjs examples/ai-news-sample.json --still --frame=200 --out=out/ai-news.png

# 세이프존 가이드 오버레이 포함
node scripts/render.mjs examples/in-this-town-mayor.json --still --safe-zones

# Remotion CLI 직접 사용도 가능
npx remotion studio src/index.ts
npx remotion render src/index.ts ReelsPovStudio out/movie.mp4
npx remotion compositions src/index.ts
```

렌더 결과물(`out/`)과 미디어 바이너리(`*.mp4`, `*.png`, `*.mp3` 등)는 `.gitignore`로 제외됩니다.

---

## 프로젝트 구조

```
reels-studio/
├─ LICENSE                       MIT
├─ README.md
├─ .env.example                  선택 환경변수 목록 (실제 키 없음)
├─ .github/workflows/ci.yml      type-check + 스크립트 검증 + dry-run
├─ examples/
│  ├─ in-this-town-mayor.json    Template #1 샘플 — 고양이 이장님 ("이 마을 이장님은 우리 집 고양이임")
│  ├─ in-this-town-boss.json     Template #1 샘플 — 팀장님 이장님 ("회의 5분 넘으면 마을 종이 울림")
│  ├─ ai-news-sample.json        Template #2 샘플 (데모 AI 뉴스)
│  └─ pov-studio-sample.json     Template #3 샘플 ("POV: AI로 '이 마을 이장님' 릴스 만들고 아무것도 안 함")
├─ studio/                       실시간 Studio Web UI (Vite + React + @remotion/player)
│  ├─ index.html                 Vite 엔트리
│  ├─ vite.config.ts             dev 5173 / preview 4173 / build → studio-dist/
│  ├─ apiPlugin.ts               Vite 미들웨어 API (GET /api/providers, POST /api/generate-script)
│  ├─ tsconfig.json              studio 타입 체크 설정
│  ├─ StudioApp.tsx              좌(AI 생성·템플릿·JSON) / 중앙(Player·타임라인) / 우(인스펙터·명령어)
│  ├─ PromptGenerator.tsx        ✨ AI 한 줄 생성 박스 (주제·템플릿 필·생성·클로드 프롬프트 복사)
│  ├─ StudioTimeline.tsx         5트랙 타임라인 + 글로우 플레이헤드 + 클릭/드래그 시킹
│  ├─ examples.ts                예시 JSON 목록 + 템플릿 연결
│  └─ styles.css                 다크 NLE 에디터 테마 (#0b0d12 · #1c2030)
├─ scripts/
│  ├─ lib/script-io.mjs          공용 로더/인자 파서
│  ├─ validate-script.mjs        JSON 스키마 검증 CLI
│  ├─ generate-script.mjs        한 줄 주제 → ReelScript JSON CLI (auto/openai/anthropic/gemini/local)
│  ├─ render.mjs                 스크립트 → Remotion 렌더 래퍼
│  ├─ publish-trial-reel.mjs     Instagram Trial Reels 페이로드/게시 헬퍼
│  ├─ generate-tts.mjs           옵션 TTS 러너 (edge-tts 무료 / Typecast·ElevenLabs 유료)
│  └─ generate-clip.mjs          옵션 AI 영상 컷 어댑터 (mock 무료 / Kling·Runway·Veo 유료)
└─ src/
   ├─ index.ts                   registerRoot
   ├─ Root.tsx                   레지스트리 → <Composition> 등록
   ├─ core/
   │  ├─ schema.ts               ReelScript 타입 + 경량 런타임 검증기 (town·news·pov)
   │  ├─ timeline.ts             훅/장면/CTA 프레임 구간 계산
   │  ├─ captions.ts             단어 단위 자막 분할·활성 자막 헬퍼
   │  ├─ promptBuilder.ts        템플릿별 시스템/유저 프롬프트 + 로컬 초안 생성기 + Claude Code 프롬프트 (비밀 없음)
   │  ├─ scriptGenerator.ts      서버 전용 LLM 호출(OpenAI·Anthropic·Gemini) + 검증/재시도 + .env 로더
   │  ├─ theme.ts                색상·폰트 스택·세이프존 상수
   │  └─ components/
   │     ├─ HookBanner.tsx       오프닝 훅 (하이라이트 + 서브텍스트)
   │     ├─ CaptionBar.tsx       하단 자막 바 (단어 하이라이트, 자동 한 줄 맞춤)
   │     ├─ CtaBanner.tsx        엔드카드 CTA (+ 팔로우 버튼)
   │     ├─ SafeZoneGuide.tsx    인스타 UI 세이프존 디버그 오버레이
   │     ├─ MediaClip.tsx        장면의 외부 영상/이미지 컷 렌더
   │     └─ text.tsx             하이라이트 분할 유틸
   └─ templates/
      ├─ types.ts                TemplateProps / TemplateDefinition
      ├─ ids.ts                  템플릿 id → 컴포지션 id (JSX 없음)
      ├─ registry.ts             ★ 템플릿 플러그인 레지스트리
      ├─ in-this-town/
      │  ├─ index.tsx            InThisTown 컴포지션 + 말풍선/위치 배지
      │  ├─ TownStage.tsx        하늘·날씨·마을·캐릭터·카메라
      │  ├─ townLayout.ts        기본 마을 배치, 포커스 프리셋, 복셀 박스 생성
      │  ├─ BlockyAvatar.tsx     블록 캐릭터 (걷기·손 흔들기·점프·응원·고양이 귀)
      │  └─ FloatingProps.tsx    떠다니는 소품 (sparkle·bread·heart·note·coin)
      ├─ ai-news/
      │  ├─ index.tsx            AiNews 컴포지션 + 헤더/진행 바
      │  ├─ NewsBackdrop.tsx     다크 그리드·글로우·회전 블록 배경
      │  └─ NewsSceneView.tsx    키네틱 헤드라인·불릿·스탯
      └─ pov-studio/
         ├─ index.tsx            PovStudio 컴포지션 (NLE 크롬 + POV 오버레이 + CTA 필)
         ├─ DeskRoomScene.tsx    코지 블록 책상룸 (SVG: 아바타·모니터·창·스탠드·네온 큐브)
         └─ NleTimeline.tsx      컴포지션 내부 5트랙 타임라인 + 글로우 플레이헤드
```

---

## 실시간 Studio Web UI (`npm run studio`)

다크 프로 NLE 스타일의 실시간 멀티트랙 편집 화면입니다. Vite + React + `@remotion/player` 로 빌드됩니다.

```bash
npm run studio        # 개발 서버 → http://127.0.0.1:5173
npm run build:studio  # 프로덕션 빌드 → studio-dist/
npm run preview:studio # 빌드 결과 미리보기 → http://127.0.0.1:4173
```

- **화면 흐름 (v4)**: 상단에 **`1. 아이디어 입력 → 2. 생성해서 보기 → 3. 영상 저장 / 로블록스 내보내기`** 3단계 표시.
- **왼쪽 패널 (1단계)**: 맨 위 **`1. 아이디어 입력`** 박스(한 줄 주제 → `2. 생성해서 보기`, 템플릿 필, API 연결 상태 배지, `클로드 프롬프트 복사`) + 템플릿 3종·예시 4종 스위처 + **접어 두는 `고급 설정 (대본 코드)`**(JSON 직접 편집 — 평소엔 닫혀 있어 처음 쓰는 사람도 겁먹지 않음, 스키마 검증 오류/경고 즉시 표시, 정리·되돌리기).
- **AI 생성 API (v3, Vite dev/preview 미들웨어)**:
  - `GET /api/providers` — 어떤 키가 설정됐는지 **불리언만** 반환 (`OPENAI_API_KEY`/`ANTHROPIC_API_KEY`/`GEMINI_API_KEY` 값은 절대 노출되지 않음)
  - `POST /api/generate-script` — `{ topic, template }` → `validateReelScript`를 통과한 `ReelScript` JSON (실패 시 자동 1회 복구 재시도, 키가 없으면 `mode: "local-draft"`)
- **중앙 (2단계)**: `@remotion/player` 가 선택한 9:16 컴포지션을 실시간 렌더. 카드 제목은 전부 한국어(`영상 정보`, `지금 이 장면`). 재생/일시정지, 프레임 스크러버, 현재 시간·프레임, `반복 재생`.
- **하단 타임라인**: 플레이어 프레임과 실시간 동기화되는 5트랙 — `장면` · `캐릭터·효과` · `자막` · `목소리`(웨이브폼 + `edge-tts 무료` / `Fish Audio (로블록스 톤)` / `Typecast` / `ElevenLabs` 배지) · `배경음악`.
  글로우 플레이헤드가 프레임과 함께 움직이고, 클립 클릭 또는 타임라인 클릭·드래그로 원하는 프레임으로 바로 이동합니다.
- **오른쪽 패널 (3단계)**: 맨 위 **렌더러 선택 스위치** — **`화사한 3D (무료)`** / **`로블록스 스튜디오 내보내기`**.
  로블록스를 고르면 **`⬇ 로블록스 스크립트 다운로드 (.luau)`**, **`📋 스크립트 복사`**, **`🤖 Claude Code + Roblox Studio MCP 프롬프트 복사`** 버튼이 나타납니다(브라우저에서 즉시 생성, 오프라인 OK).
  그 아래 **`장면 편집` 인스펙터**(훅 문구·강조 단어·부제, 장면 자막·나레이션, 뉴스/POV 문구, 말풍선, AI 컷 슬롯, 목소리 종류 — `Fish Audio (로블록스 톤)` 포함)와
  원클릭 복사 명령어(`render.mjs`, `export-roblox-studio.mjs`, `generate-tts.mjs --provider fish-audio --dry-run`, `generate-tts.mjs --execute`, `generate-script.mjs`)가 있습니다.
- **로블록스 내보내기 API (v4)**: `POST /api/export-roblox` — `{ script }` → `{ ok, fileName, luau, prompt, stats }` (스키마 검증 후 Luau + MCP 프롬프트 반환).
- **URL 파라미터**: `?example=pov-studio-sample&frame=120` 처럼 예시 id와 시작 프레임을 지정해 열 수 있습니다(스크린샷/데모용).

### 3D 렌더러 & 로블록스 스튜디오 내보내기 (v4)

```bash
# 3D 디오라마 정지 프레임 (아무 프레임이나)
node scripts/render.mjs examples/in-this-town-mayor.json --still --frame=150 --out=out/preview-three-town.png

# ReelScript JSON → 로블록스 스튜디오 Luau + Claude Code MCP 프롬프트
node scripts/export-roblox-studio.mjs examples/in-this-town-mayor.json \
  --out out/test-mayor.roblox.luau --prompt-out out/test-mayor.prompt.md
```

- **Luau 스크립트가 만드는 것**: 다이오라마 지형·파스텔 거리·꽃, 빨강·흰색 줄무늬 마켓 부스(`buildBooth`), 건물 박스(회관·빨집·잡화점·집·시계탑), 나무·연못·가로등, 블록 이장님·주민(모자 `crown`/`cap`/`cat`·옷 색·표정·손 포즈), 말풍선(`BillboardGui`), 떠다니는 소품, `day`/`sunset`/`night` 조명, **장면별 카메라 키프레임(`CFrame` + `TweenService`)**, 자막·대사 주석(`-- SCENE 1: arrive — ...`).
- 사용법: Roblox Studio → `ServerScriptService`에 Script로 붙여넣고 ▶ Play. 또는 내보낸 MCP 프롬프트를 Claude Code에 통째로 붙여넣으면 Roblox Studio MCP로 AI가 대신 만들어 줍니다.
- 캐릭터는 전부 이 저장소의 **오리지널 블록 디자인**이며 외부 캐릭터·상표 에셋은 포함하지 않습니다.
- `"renderer": "three3d" | "svg" | "roblox-studio"` — 생략하면 기존처럼 SVG(2.5D)로 렌더됩니다(하위 호환). 새 `in-this-town` 예시와 AI 생성 초안은 `"three3d"`가 기본입니다.

### AI 한 줄 생성 CLI — `scripts/generate-script.mjs`

```bash
# 로컬 초안 미리보기 (네트워크 호출·파일 쓰기 없음)
node scripts/generate-script.mjs --template in-this-town --topic "이 마을 이장님이 헬창임" --provider local --dry-run

# 실제 생성 (provider auto: OPENAI → ANTHROPIC → GEMINI 순서로 설정된 키 사용, 없으면 로컬 초안)
node scripts/generate-script.mjs --topic "이 마을 이장님이 헬창임" --out out/my-reel.json

# 특정 프로바이더 강제 + Claude Code 프롬프트 출력
node scripts/generate-script.mjs --topic "..." --provider anthropic --out out/my-reel.json --print-prompt
```

| provider | 필요한 환경변수 | 기본 모델 (`*_MODEL`로 변경) |
| --- | --- | --- |
| `openai` | `OPENAI_API_KEY` | `gpt-4.1-mini` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-sonnet-4-5` |
| `gemini` | `GEMINI_API_KEY` | `gemini-2.5-flash` |
| `local` | 없음 (0ms 로컬 초안) | `local-draft-engine` |

모든 결과는 `validateReelScript`로 검증되며, LLM 출력이 스키마를 어기면 오류를 피드백해 1회 자동 재시도합니다.
키는 서버(`process.env` 또는 저장소 루트 `.env`)에서만 읽고 화면·번들·생성 JSON 어디에도 저장되지 않습니다.

---

모든 템플릿이 같은 문서를 읽습니다. 전체 타입은 [`src/core/schema.ts`](src/core/schema.ts).

```jsonc
{
  "version": 1,
  "template": "in-this-town",           // registry.ts 에 등록된 템플릿 id
  "title": "이 마을 이장님은 누구게요?",
  "slug": "in-this-town-mayor",         // 출력 파일명 힌트
  "aspect": { "width": 1080, "height": 1920, "fps": 30 },
  "hook": {                             // 오프닝 훅
    "text": "이 마을\n이장님은~",
    "highlight": "이장님",               // 강조 색으로 칠할 부분 문자열
    "subtext": "누구게요?",
    "durationInFrames": 75
  },
  "scenes": [                           // 장면 배열 (kind: "town" | "news" | "pov")
    {
      "id": "arrive",
      "kind": "town",
      "durationInFrames": 105,
      "caption": "새 이장님이 마을에 도착했어요!",  // 자막 자동 생성에도 사용
      "location": "햇살 마을",
      "timeOfDay": "day",               // day | sunset | night
      "weather": "clear",               // clear | rain | snow
      "focus": "wide",                  // wide | hall | bakery | plaza | tower
      "props": ["sparkle"],             // sparkle | bread | heart | note | coin
      "speech": { "speaker": "이장님", "text": "안녕하세요, 새 이장님입니다!" }
      // "buildings": [...], "characters": [...] 로 마을/캐스팅 직접 지정 가능
    }
  ],
  "cta": { "text": "팔로우하고\n다음 마을 이야기 보기", "subtext": "매주 새 에피소드", "durationInFrames": 90 },
  "narration": { "text": "전체 나레이션…", "language": "ko-KR", "cues": [{ "sceneId": "arrive", "text": "…" }] },
  "captions": [                         // 생략하면 scenes[].caption 으로 자동 생성
    {
      "text": "새 이장님이 마을에 도착했어요!",
      "startMs": 2500, "endMs": 6000,
      "words": [                        // 생략하면 균등 분할
        { "text": "새", "startMs": 2500, "endMs": 2900 }
      ]
    }
  ],
  "audio": { "bgm": { "src": "audio/bgm.mp3", "volumeDb": -16, "loop": true, "duckUnderNarration": true }, "sfx": [] },
  "tts": {                              // 선택 — 없거나 "none"이면 TTS 안 함
    "provider": "edge-tts",             // edge-tts | typecast | elevenlabs | none
    "voiceId": "ko-KR-SunHiNeural",
    "speed": 1.05,
    "pitch": 0
  },
  "tags": ["roblox", "reels-template"]
}
```

`ai-news` 장면은 `kicker`, `headline`, `highlight`, `body`, `bullets[]`, `stat { value, label }`,
`accent`, `layout (hero | list | stat | quote)` 를 사용합니다.

`pov-studio` 장면(`kind: "pov"`)은 `povText`(줄바꿈 `\n` 지원), `povHighlight`, `povSubtext`, `ctaPill`(댓글 유도 CTA 필),
`mood (night | neon | sunset)`, `accent`, `avatar { hoodie, hair, skin, glasses }` 를 사용합니다.

`in-this-town` 캐릭터의 `hat` 은 `none | crown | cap | cat` — `"cat"` 은 고양이 귀·수염·작은 이장님 왕관을 그립니다.

### 장면에 외부 영상 컷 섞기 (`clip` 슬롯)

어느 장면이든 템플릿 렌더 대신 **AI 생성 영상 컷/이미지**로 바꿀 수 있습니다.

```jsonc
{
  "id": "context",
  "kind": "news",
  "durationInFrames": 105,
  "clip": {
    "type": "video_clip",          // template(기본) | video_clip | image
    "src": "clips/context.mp4",    // public/ 기준 경로 또는 공개 https URL
    "provider": "kling",           // kling | runway | veo | local
    "prompt": "네온 빛나는 미래 도시를 활공하는 카메라",
    "durationSeconds": 5
  }
}
```

- 축약형 `"mediaUrl": "clips/context.mp4"`, `"videoProvider": "kling"` 도 동일하게 동작합니다.
- 컷이 있어도 훅·자막·CTA·진행 바는 그대로 위에 올라갑니다 (템플릿 오버레이는 유지).
- `src`가 없거나 `type: "template"`이면 템플릿 장면으로 폴백합니다.

### 자막 자동 생성

- `captions`를 직접 쓰면 그 타이밍을 사용하고, `words`를 생략하면 글자 수 가중치로 단어 타이밍을 자동 분할합니다.
- `captions`를 생략하면 각 장면의 `caption` 필드에서 타임라인 기준으로 자막을 자동 생성합니다.
- 자막 바는 글자 수를 추정해 한 줄에 맞도록 폰트 크기를 자동 조절합니다.

---

## 새 템플릿 추가하기

1. `src/templates/<id>/index.tsx` 에 컴포넌트와 `calculateMetadata`(`buildTimeline` 사용)를 export 합니다.
   ```ts
   export const calculateMyTemplateMetadata: CalculateMetadataFunction<TemplateProps> = ({ props }) => {
     const timeline = buildTimeline(props.script);
     return {
       durationInFrames: timeline.totalFrames,
       fps: timeline.fps,
       width: timeline.width,
       height: timeline.height,
       props,
     };
   };
   ```
2. `src/templates/ids.ts` 의 `COMPOSITION_IDS` 에 컴포지션 id를 추가합니다.
3. `examples/` 에 샘플 JSON을 추가합니다.
4. `src/templates/registry.ts` 의 `TEMPLATES` 배열에 항목 하나만 추가하면 끝입니다.

```ts
{
  id: "my-template",
  compositionId: COMPOSITION_IDS["my-template"],
  displayName: "My Template",
  description: "…",
  examplePath: "examples/my-template-sample.json",
  component: MyTemplate,
  calculateMetadata: calculateMyTemplateMetadata,
  defaultScript: myExample as unknown as ReelScript,
}
```

`npm run validate`, `npm run type-check`, `npm run dev` 로 바로 동작을 확인할 수 있습니다.

---

## 스크립트 검증 & CI

```bash
node scripts/validate-script.mjs                  # examples/ 전체
node scripts/validate-script.mjs path/to/x.json   # 특정 파일
```

검증 항목: 버전, 템플릿 슬러그, 9:16 규격(1080×1920@30 경고), 훅 텍스트/하이라이트, 장면 id 중복,
장면별 필수 필드(kind별), 건물/캐릭터/소품 enum, HEX 색, 자막 시간/단어 순서, 나레이션 cues의 장면 참조,
`tts`, `clip`, `audio` 등. 경고(warning)는 실패로 처리하지 않습니다.

`.github/workflows/ci.yml` 은 push/PR 마다 다음을 실행합니다.

1. `npm ci`
2. `npm run type-check`
3. `node scripts/validate-script.mjs examples`
4. `publish-trial-reel.mjs --dry-run`
5. `generate-tts.mjs --dry-run` (edge-tts / typecast / elevenlabs)
6. `generate-clip.mjs --dry-run` (kling / runway / veo / mock)

---

## 옵션 프로바이더 (유료 AI 성우·영상 컷)

> **기본 렌더는 100% 무료입니다.** 아래 유료 프로바이더는 전부 **선택**이며, 스크립트의 `tts`를
> `"none"`/생략하거나 `clip`을 쓰지 않으면 아무 비용도 발생하지 않습니다.
> 모든 스크립트는 **기본이 dry-run** 이고, 키는 **환경변수로만** 받습니다 (하드코딩 금지, `.env` 커밋 금지).

### 1) TTS — `scripts/generate-tts.mjs`

| provider | 비용 | 필요 env | 비고 |
| --- | --- | --- | --- |
| `edge-tts` *(기본)* | **무료** | 없음 | Microsoft Edge TTS CLI. `pip install edge-tts` 후 `--execute`로 생성 |
| `typecast` | 유료 (문자 수/크레딧) | `TYPECAST_API_KEY` | `api.typecast.ai/v1/text-to-speech`, 모델 `ssfm-v31` |
| `elevenlabs` | 유료 (구독 크레딧) | `ELEVENLABS_API_KEY` | `api.elevenlabs.io/v1/text-to-speech/{voice_id}` |
| `fish-audio` | 유료 (**`s3-pro-free` $0 테스트** / `s3-pro` 300자 한국어 릴스 약 **$0.013**) | `FISH_AUDIO_API_KEY` (+ 선택 `FISH_AUDIO_REFERENCE_ID`) | "로블록스 톤" 바이럴 레시피 (`Fish Audio – In this town Roblox`). `api.fish.audio/v1/tts`, 기본 모델 `s3-pro-free` |
| `none` | 무료 | 없음 | TTS 건너뜀 |

```bash
# 요청 형태만 미리보기 (비용 0, 키 불필요)
node scripts/generate-tts.mjs --dry-run examples/in-this-town-mayor.json
node scripts/generate-tts.mjs --dry-run examples/in-this-town-mayor.json --provider=typecast
node scripts/generate-tts.mjs --dry-run examples/ai-news-sample.json --provider=elevenlabs --voice=<voice_id>

# 실제 생성 (무료 CLI): edge-tts 설치 후
node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json

# Fish Audio "로블록스 톤" — 요청 형태만 미리보기 (무과금)
node scripts/generate-tts.mjs --provider fish-audio --dry-run examples/in-this-town-mayor.json

# 실제 생성 (유료): 키를 환경변수로 직접 전달할 때만 호출됩니다
TYPECAST_API_KEY=... node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json --provider=typecast
ELEVENLABS_API_KEY=... node scripts/generate-tts.mjs --execute examples/ai-news-sample.json --provider=elevenlabs --voice=<voice_id>
FISH_AUDIO_API_KEY=... FISH_AUDIO_REFERENCE_ID=... node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json --provider=fish-audio
FISH_AUDIO_API_KEY=... FISH_AUDIO_REFERENCE_ID=... node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json --provider=fish-audio --model s3-pro
```

- 우선순위: CLI `--provider` > 스크립트 `tts.provider` > `edge-tts`
- 보이스/속도/피치: CLI `--voice/--speed/--pitch` > `script.tts.voiceId/speed/pitch`
- 출력 기본 경로: `public/audio/<slug>-narration.mp3`
- 다른 provider의 보이스 ID가 남아 있으면 dry-run에서 경고를 띄웁니다.
- 사내 방침에 따라 키 없는 `--execute`는 즉시 중단하고 안내만 출력합니다.

### 2) AI 영상 컷 — `scripts/generate-clip.mjs`

| provider | 비용 | 필요 env | 비고 |
| --- | --- | --- | --- |
| `mock` *(기본)* | **무료** | 없음 | `public/clips/<scene>.svg` 플레이스홀더 생성 → 섞기 테스트용 |
| `kling` | 유료 (크레딧) | `KLING_API_KEY` | `POST api.klingai.com/v1/videos/text2video` 형태 |
| `runway` | 유료 (크레딧) | `RUNWAY_API_KEY` | `POST api.dev.runwayml.com/v1/text_to_video` 형태 |
| `veo` | 유료 (요금) | `GEMINI_API_KEY` | Gemini API `:predictLongRunning` 형태 (`VEO_MODEL`로 모델 지정) |

```bash
# 프롬프트/길이/비율 페이로드 미리보기 (비용 0)
node scripts/generate-clip.mjs --dry-run examples/in-this-town-mayor.json --scene=arrive --provider=kling
node scripts/generate-clip.mjs --dry-run examples/ai-news-sample.json --scene=context --provider=runway --prompt="네온 도시를 활공하는 카메라" --duration=8
node scripts/generate-clip.mjs --dry-run examples/ai-news-sample.json --scene=context --provider=veo

# 무료 mock 플레이스홀더 생성 (공개 에셋 포함)
node scripts/generate-clip.mjs --execute examples/ai-news-sample.json --scene=intro --provider=mock
```

- **유료 provider는 `--execute`를 줘도 자동 호출하지 않습니다.** 엔드포인트·인증·모델명이 자주 바뀌고
  실수로 과금되는 것을 막기 위해, 이 스타터는 `--dry-run` 페이로드와 장면 `clip` 스니펫만 만들어 줍니다.
  출력된 요청을 프로바이더 공식 SDK/콘솔에서 실행한 뒤, 결과 MP4를 `public/clips/<scene>.mp4`에 두고
  `clip.src`를 연결하세요.
- 대략적인 비용 감각: AI 영상 컷은 보통 짧은 클립(5초 안팎)도 1회 생성에 수천 원~수만 원대가 나올 수 있어,
  템플릿 장면 대부분을 그대로 두고 **후킹 컷 1~2개만** 유료로 섞는 방식을 권장합니다. TTS는 문자 수 기준이라
  20초 릴스 1편당 수백 원 이하로 시작하는 경우가 많습니다(프로바이더 요금표에 따라 다름).

### 3) 스크립트에서 토글하기

```jsonc
// 무료 기본 (TTS 없음)
// "tts": { "provider": "none" }

// 유료 성우 (선택)
"tts": { "provider": "typecast", "voiceId": "tc_...", "speed": 1.0, "pitch": 0 }

// 특정 장면만 AI 영상 컷으로 교체 (선택)
"scenes": [
  { "id": "hook-cut", "kind": "news", "durationInFrames": 105,
    "clip": { "type": "video_clip", "src": "clips/hook-cut.mp4", "provider": "kling", "prompt": "..." } }
]
```

---

## Instagram Trial Reels 게시

Meta Graph API(Instagram Login 호스트 `graph.instagram.com`)의 `trial_params`로 트라이얼 릴스를 게시하는 흐름을
그대로 담았습니다.

```bash
# 기본: dry-run (네트워크 요청 없음, env 불필요)
node scripts/publish-trial-reel.mjs --dry-run examples/in-this-town-mayor.json
node scripts/publish-trial-reel.mjs --dry-run examples/ai-news-sample.json --graduation=SS_PERFORMANCE

# 실제 게시 (명시적으로 --execute + 공개 HTTPS URL + env 필요)
IG_USER_ID=... IG_ACCESS_TOKEN=... node scripts/publish-trial-reel.mjs --execute \
  examples/in-this-town-mayor.json --video-url=https://cdn.example.com/reels/in-this-town-mayor.mp4
```

호출 순서:

1. `POST /<IG_ID>/media` — `{ media_type: "REELS", video_url, caption, trial_params: { graduation_strategy } }`
2. `GET /<CONTAINER_ID>?fields=status_code` — `FINISHED` 될 때까지 폴링
3. `POST /<IG_ID>/media_publish` — `{ creation_id }`
4. `GET /<MEDIA_ID>?fields=permalink`

- `graduation_strategy`: `MANUAL`(앱에서 직접 승격) | `SS_PERFORMANCE`(성과가 좋으면 자동 승격)
- `video_url`은 Meta가 직접 다운로드하므로 **외부에서 공개 접근 가능한 HTTPS URL**이어야 합니다.
- Instagram 프로페셔널 계정 + `instagram_business_basic`, `instagram_business_content_publish` 권한이 필요합니다.
- 기본 API 버전은 `v27.0` (`--api-version` 또는 `IG_API_VERSION`으로 변경).

---

## 오디오

`audio.bgm` / `audio.sfx` 필드는 스키마와 검증기, 렌더 파이프라인 메타데이터용으로 예약되어 있습니다.
현재 샘플 렌더는 무음으로 출력되며, 오디오 자동 믹싱(`<Audio>` 연결, BGM 더킹, SFX 큐)은 아래 로드맵 1순위입니다.

> **BGM 분위기 메모**: 바이럴 "로블록스 마을" 릴스는 `TEMPOREX – Numbers` 같은 잔잔한 루프를 배경에 까는 경우가 많습니다.
> 저작권 있는 오디오 파일은 이 저장소에 커밋하지 않습니다 — 원하는 트랙을 직접 `public/audio/`에 두고 `audio.bgm.src`로 가리키세요.

---

## 로드맵

- [x] **실시간 Studio Web UI**: `@remotion/player` + 멀티트랙 타임라인 + 라이브 JSON 편집기 + 장면 인스펙터
- [x] **Template #3 `pov-studio`**: 블록 책상룸 + NLE 에디터 배경 + POV 오버레이 + 댓글 유도 CTA 필
- [ ] **오디오 자동 믹싱**: `audio.bgm`/`sfx`를 Remotion `<Audio>`로 연결, 나레이션 구간 더킹
- [ ] **TTS + 자동 자막 파이프라인**: `generate-tts.mjs` 결과를 `narration`과 길이 맞춰 장면 길이 자동 조정, VTT → `captions` 변환
- [ ] **AI 뉴스 파이프라인**: RSS/릴리스 노트 → `ai-news` 스크립트 자동 초안
- [ ] **Trial Reels 자동화**: 렌더 → 공개 호스팅 업로드 → `publish-trial-reel.mjs --execute` 원클릭
- [ ] **추가 템플릿**: 실험/리뷰 포맷, GPT-6.3 Astra 같은 신기능 분석 전용 레이아웃
- [x] **three.js 3D 디오라마 렌더러 (v4)**: `"renderer": "three3d"` — 파스텔 3D 마을, 줄무늬 부스, 블록 캐릭터, 외곽선 자막
- [x] **로블록스 스튜디오 내보내기 (v4)**: Luau 스크립트 + Claude Code + Roblox Studio MCP 프롬프트
- [x] **Fish Audio TTS 어댑터 (v4)**: "로블록스 톤" 보이스 레시피, 기본 dry-run 안전장치
- [x] **한국어 Studio UI (v4)**: 3단계 흐름 + 렌더러 스위치 + 접이식 대본 코드
- [ ] **유료 영상 컷 실연결**: Kling/Runway/Veo SDK 래퍼 + 폴링 + `public/clips/` 자동 저장

---

## 안전·개인정보

- 이 저장소는 **공개 레포**입니다. 실제 이름·이메일·전화번호·계정 토큰·API 키는 포함하지 않습니다.
- 모든 비밀값은 환경변수(`.env.example` 참고)로만 전달하며, `.env*` 파일과 렌더 결과물은 `.gitignore` 처리됩니다.
- 스크립트의 dry-run은 **네트워크 호출을 하지 않습니다.** 과금·외부 게시는 `--execute`를 명시해야만 일어납니다.
- 예시 스크립트의 인물·수치·모델명(예: "Astra 6.3")은 템플릿 데모용 **가상 샘플**입니다.

## 라이선스

[MIT](LICENSE) © 2026 reels-studio contributors
