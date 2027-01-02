export type Profile = {
  id: string;
  display_name: string;
  avatar: string;
  speak_start_date: string;
  speak_repeat_target: number;
  daily_reading_minutes: number;
  role: "member" | "admin";
  is_admin: boolean;
  created_at: string;
};

export type SpeakDay = {
  day: number;
  title: string;
  explanation: string | null;
  vocab: string | null;
};

export type SpeakSentence = {
  id: number;
  day: number;
  no: number;
  en: string;
  ko: string | null;
  note: string | null;
};

export type SpeakProgress = {
  sentence_id: number;
  read_count: number;
  starred: boolean;
  last_read_at: string | null;
};

export type Book = {
  id: string;
  title: string;
  author: string | null;
  level: string | null;
  total_pages: number | null;
  current_page: number;
  status: "wish" | "reading" | "done";
  started_on: string | null;
  finished_on: string | null;
  rating: number | null;
  review: string | null;
  library_book_id: string | null;
  created_at: string;
};

export type LibraryBook = {
  id: string;
  title: string;
  author: string | null;
  level: string | null;
  description: string | null;
  difficulty: number | null; // 난이도 별 1~5 (관리자 설정)
  total_pages: number;
  word_count: number | null;
  cover_url: string | null;
  content_url: string | null;
  content_path: string | null;
  cover_path: string | null;
  uploaded_by: string | null;
  chapter_count: number | null;
  created_at: string;
};

export type EbookContent = {
  id: string;
  title: string;
  author: string;
  words: number;
  totalPages: number;
  toc: { title: string; page: number }[];
  pages: { c: number; p: string[] }[];
};

export type ReadingLog = {
  id: string;
  book_id: string;
  log_date: string;
  page_from: number | null;
  page_to: number | null;
  minutes: number;
  memo: string | null;
  created_at: string;
};

export type Vocab = {
  id: string;
  word: string;
  meaning: string | null;
  example: string | null;
  source: "book" | "speak" | "diary" | "etc";
  book_id: string | null;
  mastered: boolean;
  created_at: string;
};

export type DiaryFeedback = {
  corrected: string;
  score: number;
  overall: string;
  corrections: { original: string; corrected: string; reason: string }[];
  expressions: { expression: string; meaning: string; example: string }[];
};

export type DiaryEntry = {
  id: string;
  entry_date: string;
  title: string | null;
  content: string;
  mood: string | null;
  word_count: number;
  feedback: DiaryFeedback | null;
  feedback_at: string | null;
  updated_at: string;
};

export type FamilyRow = {
  user_id: string;
  display_name: string;
  avatar: string;
  total_reads: number;
  today_reads: number;
  sentences_done: number;
  diary_count: number;
  books_done: number;
  reading_minutes_7d: number;
};

export type Editorial = {
  id: string;
  url: string | null;
  title: string;
  source: string | null;
  published_on: string | null;
  body: string;
  created_at: string;
};

export type EditorialTopic = {
  id: string;
  editorial_id: string;
  no: number;
  question: string;
  hint: string | null;
};

export type EditorialOpinion = {
  id: string;
  topic_id: string;
  user_id: string;
  content: string;
  questions: string[] | null;
  updated_at: string;
};

/** 아직 올리지 않은 내 글 (본인만 볼 수 있음) */
export type EditorialDraft = { topic_id: string; content: string; updated_at: string };

export type EditorialSubmission = { editorial_id: string; topic_id: string; user_id: string };
