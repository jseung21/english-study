# 우리집 영어 공부 (english-study)

가족 3명이 각자 진도를 관리하는 맞춤 영어 학습 웹입니다.

| 모듈 | 기능 |
| --- | --- |
| 🗣️ 5000번 소리내어 말하기 | 90일차 교재 문장, 문장별 반복 횟수(기본 5회) 기록, 원어민 음성 듣기(TTS), 🎤 말하기 체크(음성인식 일치율 80% 이상이면 자동 +1), 영어/한국어 가리기, 별표 복습, 집중 연습 모드, 오탈자 수정 |
| 📚 영어책 읽기 | 내 책장(읽는 중/다 읽음/읽고 싶은 책), 날짜별 쪽수·시간·메모 기록, 진행률, 책별 단어 모으기, 단어장 플래시카드, 완독 감상 |
| ✍️ 영어 일기 | 달력, 기분, 글감 제안, 단어 수, 🤖 AI 첨삭(고쳐 쓴 글 비교·고친 이유·추천 표현 → 단어장 담기) |
| 🏠 홈 | 오늘 할 일, 연속 학습일, 12주 히트맵, 가족 현황 |

## 구조

- **Next.js 16 (App Router)** – 화면은 클라이언트 컴포넌트, Supabase JS로 직접 데이터 접근
- **Supabase** – Auth(이메일/비밀번호), Postgres + RLS(본인 데이터만 접근), 가입 인원 3명 제한 트리거
- **Vercel** – GitHub `main` 푸시 시 자동 배포, AI 첨삭은 Vercel AI Gateway(OIDC 자동 인증)

```
src/app/            page.tsx(홈) speak/ books/ diary/ settings/ api/diary-feedback/
src/lib/            supabase, auth, speech(TTS/STT), date, types
supabase/migrations DB 스키마
```

## 환경변수 (Vercel에 등록됨)

| 이름 | 설명 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable 키 |
| `AI_MODEL` | 일기 첨삭 모델 (기본 `anthropic/claude-haiku-5.5`) |

로컬 개발: `.env.local`에 위 값을 넣고 `npm install && npm run dev`.

## 교재 데이터

교재 문장은 저작권이 있는 자료이므로 **이 저장소에 포함하지 않고** Supabase DB(로그인한 가족만 읽기 가능)에만 저장합니다.
스캔(OCR)으로 추출해 오탈자가 있을 수 있으며, 앱의 문장 카드에서 ✏️를 눌러 고칠 수 있습니다.
