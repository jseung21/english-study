# 우리집 영어 공부 (english-study)

가족 3명이 각자 진도를 관리하는 맞춤 영어 학습 웹입니다.

| 모듈 | 기능 |
| --- | --- |
| 🗣️ 5000번 소리내어 말하기 | 90일차 교재 문장, 문장별 반복 횟수(기본 5회) 기록, 원어민 음성 듣기(TTS), 🎤 말하기 체크(음성인식 일치율 80% 이상이면 자동 +1), 영어/한국어 가리기, 별표 복습, 집중 연습 모드, 오탈자 수정 |
| 📚 영어책 읽기 | 내 책장(읽는 중/다 읽음/읽고 싶은 책), 날짜별 쪽수·시간·메모 기록, 진행률, 책별 단어 모으기, 단어장 플래시카드, 완독 감상 |
| ✍️ 영어 일기 | 달력, 기분, 글감 제안, 단어 수, 🤖 AI 첨삭(고쳐 쓴 글 비교·고친 이유·추천 표현 → 단어장 담기) |
| 📰 사설 토론 | 관리자가 사설 URL 등록 → 본문 저장 → AI가 논제 3가지 추출, 가족 각자 의견 작성(내 의견을 올려야 다른 가족 의견이 열림), 임시 저장, 💭 생각을 넓히는 질문 |
| 🏠 홈 | 오늘 할 일, 연속 학습일, 12주 히트맵, 가족 현황 |
| 🛡️ 관리자 | 진행 대시보드(사용자별 진도·5000번 누적·30일 차트·2주 체크·항목 비교), 사용자별 상세(90일 격자, 별표 문장, 책장·독서 기록, 일기·첨삭, 단어장) — 읽기 전용 |

## 구조

- **Next.js 16 (App Router)** – 화면은 클라이언트 컴포넌트, Supabase JS로 직접 데이터 접근
- **Supabase** – Auth(이메일/비밀번호), Postgres + RLS(본인 데이터만 접근), 가입 인원 3명 제한 트리거
- **Vercel** – GitHub `main` 푸시 시 자동 배포, AI 첨삭은 Vercel AI Gateway(OIDC 자동 인증)

```
src/app/            page.tsx(홈) speak/ books/ diary/ editorials/ settings/ api/
src/lib/            supabase, auth, speech(TTS/STT), date, types
supabase/migrations DB 스키마
```

## 관리자 권한

두 가지 방식이 있습니다. 현재는 학습자 계정 1개(jaeseung.p@gmail.com)에 관리자 권한이 부여되어 있습니다.

- **학습자 겸 관리자** — 학습 메뉴는 그대로, 상단에 별도 '🛡️ 관리자 메뉴' 줄이 보입니다.
  ```sql
  update public.profiles p set is_admin = true from auth.users u where u.id = p.id and lower(u.email) = 'someone@example.com';
  ```
- **관리 전용 계정** — 학습자 3명 제한에 포함되지 않고 관리 화면만 보입니다. 이메일을 먼저 등록한 뒤 그 이메일로 가입하세요.
  ```sql
  insert into public.admin_emails(email) values ('admin@example.com');
  ```

관리자는 모든 학습자의 기록을 볼 수 있지만 수정할 수는 없습니다. 본인 role은 앱에서 바꿀 수 없습니다.

## 사설 토론

- 관리자가 **＋ 사설 등록**에 URL을 넣으면 서버(`/api/editorials`)가 그 페이지 한 장만 가져와 제목·신문사·날짜·본문을 저장하고, `/api/editorials/topics`가 논제 3가지를 뽑습니다. 네이버 뉴스 주소를 우선 지원하고 다른 신문사 사이트는 일반적인 기사 구조로 찾습니다 (`src/lib/articleExtract.ts`).
- 사이트가 거부하거나 본문을 못 찾으면 우회하지 않고, 본문을 직접 붙여넣는 칸을 보여 줍니다.
- 쓰던 의견은 멈출 때마다 자동으로, 또는 **임시 저장** 버튼으로 DB(`editorial_drafts`)에 저장되어 다른 기기에서도 이어 쓸 수 있습니다. 본인만 볼 수 있고, 의견을 올리면 지워집니다.
- 논제는 누군가 의견을 올렸거나 임시 저장한 뒤에는 다시 뽑을 수 없습니다 (문구 수정은 가능).
- 다른 가족의 의견은 같은 논제에 내 의견을 올린 뒤에만 보입니다 (임시 저장만으로는 열리지 않음). 화면이 아니라 DB 정책(RLS)으로 막으며 학습자 겸 관리자도 같습니다.
- 사설 본문은 저작권이 있는 자료이므로 DB(로그인한 가족만 읽기)에만 저장하고 이 저장소에는 넣지 않습니다.
- AI는 일기 첨삭과 같은 설정(`OPENAI_API_KEY` 우선, 실패하면 `AI_MODEL`)을 씁니다.

## 환경변수 (Vercel에 등록됨)

| 이름 | 설명 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable 키 |
| `AI_MODEL` | 일기 첨삭·단어 뜻 모델 (기본 `google/gemini-2.5-flash-lite`, AI Gateway 무료 등급의 월 $5 크레딧으로 사용). 실패하거나 늦으면 `openai/gpt-4o-mini`가 대신함 (`src/lib/askModel.ts`) |
| `OPENAI_API_KEY` | (선택) OpenAI API 키. 등록하면 일기 첨삭에 `gpt-6.1-terra`를 먼저 쓰고, 실패하면 위 모델로 넘어감. 비용은 OpenAI 계정으로 청구 |
| `OPENAI_MODEL` | (선택) 일기 첨삭용 OpenAI 모델 (기본 `gpt-6.1-terra`). `reasoning.effort: none`을 지원하는 모델 권장 |

로컬 개발: `.env.local`에 위 값을 넣고 `npm install && npm run dev`.

## 전자책(도서관) 추가하기

**앱에서 올리기(권장):** 영어책 읽기 → 📖 도서관 → 📤 EPUB 올리기. 브라우저에서 변환되어 Supabase Storage 비공개 버킷(`ebooks`)에 저장되며 로그인한 가족만 읽을 수 있습니다. DRM 없는 EPUB만 가능합니다. 올린 사람과 관리자가 삭제할 수 있습니다.

**저장소에 기본 도서로 넣기(퍼블릭 도메인만):**

퍼블릭 도메인 또는 공개 배포가 허용된 EPUB만 넣으세요 (저장소가 공개 상태입니다).

```bash
pip install beautifulsoup4 lxml pillow
python3 scripts/epub_to_json.py 책.epub <book-id>      # public/ebooks/<book-id>/book.json, cover.jpg 생성
```

출력된 쪽수·단어 수로 Supabase에 등록:

```sql
insert into public.library_books (id, title, author, level, description, total_pages, word_count, cover_url, content_url)
values ('<book-id>', '제목', '저자', '레벨', '소개', <쪽수>, <단어 수>, '/ebooks/<book-id>/cover.jpg', '/ebooks/<book-id>/book.json');
```

## 교재 데이터

교재 문장은 저작권이 있는 자료이므로 **이 저장소에 포함하지 않고** Supabase DB(로그인한 가족만 읽기 가능)에만 저장합니다.
스캔(OCR)으로 추출해 오탈자가 있을 수 있으며, 앱의 문장 카드에서 ✏️를 눌러 고칠 수 있습니다.

## 교재 회차 설명 페이지 (소리내어 말하기)

- 「5000번 소리내어 말했다」 각 일차 앞의 설명 페이지(핵심 설명·표·단어 예습)를 원본 이미지로 보여줍니다. 말하기 화면의 **📘 이 일차 설명 보기** 버튼을 누르면 됩니다.
- 저작권 보호: 이미지는 `private-assets/lessons/<일차>-<n>.bin`에 **AES-256-GCM으로 암호화**되어 있고, 로그인한 사용자만 `/api/lesson-image?day=&n=`를 통해 복호화된 이미지를 받습니다. 키는 Vercel 환경변수 `LESSON_KEY`(sensitive)에만 있고 저장소에는 없습니다.
- 일차별 페이지 수는 `src/lib/lessonManifest.json`에 있습니다.

## 영한 사전 (책읽기 단어 뜻)

- 책에서 단어를 누르면 `public/dict/en-ko.json` 사전에서 뜻이 **바로** 표시됩니다 (AI 호출 없음). 변화형(looked, went, bulldozing 등)은 원형으로 찾아 줍니다 (`src/lib/dict.ts`).
- 문장 속 정확한 뜻이 필요하면 그 아래 "🤖 이 문장에서의 뜻 보기"(AI)를 누르면 됩니다.
- 데이터: [@langle/en-ko](https://github.com/stkhat/langle) (Wiktionary 기반, **CC BY-SA 4.0**) → `scripts/build_dict.py` 로 축약. 라이선스·출처는 `public/dict/LICENSE.txt`.
