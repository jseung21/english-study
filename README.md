# 우리집 영어 공부 (english-study)

가족 3명이 각자 로그인해서 쓰는 영어 학습 웹입니다.

- **🗣️ 5000번 소리내어 말했다**: 90일차 · 1000문장. 문장마다 5번씩 소리내어 말하고 `+1` 을 눌러 기록합니다. 🔊 버튼으로 원어민 발음(브라우저 음성)을 듣고, "한글 보고 영어로" 모드로 영작 연습도 할 수 있습니다. 글자가 틀린 문장은 ✏️ 로 바로 고칠 수 있습니다.
- **📚 영어책 읽기**: 책을 등록하고 날마다 몇 쪽까지 읽었는지, 시간, 새 단어, 메모를 기록합니다.
- **✍️ 영어 일기**: 날짜·기분과 함께 영어 일기를 쓰고 단어 수를 확인합니다.
- **🏠 홈**: 오늘 말하기 횟수, 읽은 쪽수, 일기 작성 여부, 연속 학습일과 최근 4주 기록.

모든 기록은 사용자별로 분리됩니다(Supabase RLS). 문장 데이터만 가족이 함께 씁니다.

기술: Next.js 16 (App Router) + Supabase (Auth, Postgres) + Tailwind CSS, Vercel 배포.

---

## 처음 설정하기

### 1. Supabase 에 표 만들기
1. Supabase 대시보드 → 프로젝트 `english-study` → 왼쪽 **SQL Editor** → **New query**
2. 이 저장소의 [`supabase/schema.sql`](supabase/schema.sql) 내용을 전부 붙여넣고 **Run**

### 2. 문장 데이터 넣기
책 본문은 저작권이 있어서 **이 공개 저장소에는 넣지 않았습니다.** 따로 받은 `seed_speaking.sql` 파일 내용을 SQL Editor 에 붙여넣고 **Run** 하세요. (다시 실행해도 진도는 지워지지 않습니다.)

### 3. 가족 계정 만들기
1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**
2. 이메일과 비밀번호를 넣고 **Auto Confirm User** 를 켠 채로 만듭니다. 3명 모두 반복.
3. 아무나 가입하지 못하게: **Authentication → Sign In / Providers** 에서 **Allow new users to sign up** 을 끕니다.
4. 이름(별명)은 로그인 후 오른쪽 위 이름 → 설정에서 바꿀 수 있습니다.

### 4. Vercel 환경변수
1. Supabase → **Project Settings → API Keys**(또는 **Data API**)에서
   - Project URL
   - Publishable key (`sb_publishable_...`) — 없으면 `anon` key
   를 복사합니다.
2. Vercel → 프로젝트 → **Settings → Environment Variables** 에 추가 (Production, Preview, Development 모두 체크)
   | 이름 | 값 |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (또는 anon key) |
3. **Deployments** → 최신 배포 오른쪽 `⋯` → **Redeploy**

`service_role` / `secret` 키는 절대 넣지 마세요. 이 앱에는 필요 없습니다.

---

## 내 컴퓨터에서 실행 (선택)

```bash
cp .env.example .env.local   # 값 채우기
npm install
npm run dev                  # http://localhost:3000
```
