export type DaySummary = {
  day: number;
  title: string;
  is_review: boolean;
  total: number;
  done: number;
  reps: number;
};

export type Sentence = {
  id: number;
  day: number;
  num: number;
  english: string;
  korean: string;
  note: string;
};

export type Book = {
  id: number;
  title: string;
  author: string;
  total_pages: number | null;
  current_page: number;
  status: "want" | "reading" | "done";
  started_on: string | null;
  finished_on: string | null;
  created_at: string;
};

export type ReadingLog = {
  id: number;
  book_id: number;
  log_date: string;
  end_page: number | null;
  pages_read: number;
  minutes: number;
  memo: string;
  words: string;
};

export type DiaryEntry = {
  id: number;
  entry_date: string;
  title: string;
  content: string;
  mood: string;
  note_ko: string;
  created_at: string;
  updated_at: string;
};
