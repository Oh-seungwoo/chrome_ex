# AGENTS.md - Quick Clipper 프로젝트 마스터 가이드

이 문서는 AI 코딩 에이전트가 영진직업전문학교 과제인 **Quick Clipper**(크롬 확장프로그램, Manifest V3)를 개발할 때 참조하는 최상위 컨텍스트 및 일정 관리 문서입니다.

## 1. 프로젝트 개요
- **제품명**: Quick Clipper (웹페이지 핵심 요약 & 텍스트 하이라이트 메모장)
- **대상 플랫폼**: Google Chrome (Manifest V3)
- **핵심 목표**: 웹페이지에서 드래그한 텍스트를 2단계 이내(우클릭/단축키)로 저장·하이라이트하고, 필요 시 Google Gemini API로 선택 영역 또는 본문 전체를 **한국어 3줄**로 요약.
- **제외 범위 (Scope Out - 절대 구현 금지)**: 태그/폴더 분류, 사용자 메모 입력, 페이지 재방문 시 하이라이트 자동 복원, 다중 클립 모아 요약, 노션/드라이브 내보내기, 자체 프록시 서버 구축.

## 2. 학교 과제 필수 3대 조건 매핑
본 프로젝트는 과제 평가 기준인 3가지 필수 조건을 다음과 같이 충족해야 합니다.

| 필수 조건 | Quick Clipper 적용 방식 | 주요 사용 기술 / API |
|---|---|---|
| **조건 1. 외부 API 사용** | Google Gemini API 연동 (선택 영역/본문 3줄 한국어 요약 및 키 연결 테스트) | `fetch`, `host_permissions` (`https://generativelanguage.googleapis.com/*`) |
| **조건 2. 크롬 내장 API 사용** | 클립 동기화 저장, 로컬 API 키 저장, 우클릭 메뉴, 사이드 패널, 단축키, 새 탭 열기 | `chrome.storage` (sync/local), `chrome.contextMenus`, `chrome.sidePanel`, `chrome.commands`, `chrome.tabs` |
| **조건 3. 브라우저 조작** | 웹페이지 내 저장 텍스트 형광펜 하이라이트, 토스트 알림 삽입, 본문 텍스트 추출 | `content.js` (DOM 조작), `chrome.scripting.executeScript` |

## 3. 권장 디렉토리 구조 (순수 JS / MV3)
빌드 도구 없이 크롬 확장프로그램 관리(`chrome://extensions`)에서 즉시 로드 및 디버깅할 수 있도록 순수 ES6+ JS/HTML/CSS 구조를 권장합니다.

```text
quick-clipper/
├── manifest.json          # MV3 설정, 권한, 단축키, 사이드 패널/옵션 등록
├── background.js          # Service Worker (우클릭 메뉴, 단축키, Gemini API 호출)
├── content.js             # 선택 텍스트/본문 추출, 다중 노드 하이라이트, 토스트 UI
├── highlight.css          # 형광펜 및 토스트 전용 스타일 (호스트 페이지 충돌 방지)
├── sidepanel.html         # 사이드 패널 UI (클립 목록, 요약 결과, 용량 게이지)
├── sidepanel.js           # 사이드 패널 로직
├── sidepanel.css          # 사이드 패널 스타일
├── options.html           # 설정 화면 (API 키, 연결 테스트, 상시 안내 문구, 동의 관리)
├── options.js             # 설정 화면 로직
├── options.css            # 설정 화면 스타일
├── config.js              # 상수 관리 (모델명, 글자 수 제한, 액션 상수 등)
├── icons/                 # 16, 48, 128px 아이콘
└── README.md              # 최종 제출 및 송암전 출품용 설명서
```

## 4. 프로젝트 개발 일정 및 마일스톤 (12/3 ~ 12/16)
에이전트는 학교 일정에 맞춰 아래 순서대로 기능을 구현하고 검증합니다.

1. **1단계: 외부 API 연결 (12/4 ~ 12/8)** - *조건 1 집중*
   - `manifest.json` 기본 세팅 및 `host_permissions` 등록.
   - `options.html/js`: Gemini API 키 입력(`storage.local`), `[키 발급하러 가기]`, `[연결 테스트]`, 상시 안내 문구 구현.
   - `background.js`: Gemini API 한국어 3줄 요약 호출 모듈 및 에러 코드별 메시지 매핑 구현.
2. **중간 점검 / 발표 (12/9)**
   - API 키 연결 테스트 및 기본 요약 동작 시연 가능 상태 확보.
3. **2단계: 크롬 내장 API 적용 (12/10 ~ 12/11)** - *조건 2 집중*
   - `chrome.contextMenus` (우클릭 저장/요약), `chrome.commands` (단축키 저장/요약).
   - `chrome.storage.sync` 클립 개별 키 저장 및 용량 계산/제한 처리.
   - `chrome.sidePanel` UI (최신순 목록, 원문 새 탭 열기, 복사, 삭제, 용량 표시, 최초 1회 동의 모달).
4. **3단계: 브라우저 조작 구현 (12/11 ~ 12/15)** - *조건 3 집중*
   - `content.js`: 다중 DOM 노드 분할 형광펜 하이라이트, 토스트 알림, `<article>`/`<main>` 우선 본문 추출.
   - 예외 페이지(`chrome://`, 웹 스토어, `input`/`textarea`) 방어 로직 적용.
5. **4단계: 테스트, README 정리 및 최종 제출 (12/15 ~ 12/16)**
   - 전체 시나리오 QA, 키보드 접근성 점검, `README.md` 작성 (송암학생작품대전 제출 고려).

## 5. 참조 문서
- 세부 코딩 규칙, 보안/개인정보 제약사항, 에러 처리 기준은 `INSTRUCTIONS.md`를 따릅니다.
- 기능별 핵심 구현 패턴과 기술 스니펫은 `SKILLS.md`를 따릅니다.