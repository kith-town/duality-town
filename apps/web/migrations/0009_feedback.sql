-- Feedback notes waiting to be filed as GitHub issues (@kithtown/worker/feedback).
create table if not exists feedback (
  id integer primary key autoincrement,
  sender text not null,
  source text not null,
  kind text not null,
  text text,
  page text,
  created_at integer not null,
  issue integer,
  attempts integer not null default 0,
  filing_since integer
);
create index if not exists feedback_by_sender on feedback (sender, created_at);
create index if not exists feedback_by_created on feedback (created_at);
