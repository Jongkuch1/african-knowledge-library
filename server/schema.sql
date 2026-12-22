CREATE TABLE IF NOT EXISTS users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text,
  google_sub    text UNIQUE,
  role          text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Accounts made with Google have no password. These two lines update databases made before Google sign-in.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;

-- Only a hash of each session token is stored, so a leaked table can't be used to log in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS countries (
  iso               char(2) PRIMARY KEY,
  slug              text NOT NULL UNIQUE,
  name              text NOT NULL,
  official_name     text NOT NULL,
  region            text NOT NULL CHECK (region IN ('Northern Africa', 'Western Africa', 'Central Africa', 'Eastern Africa', 'Southern Africa')),
  capital           text NOT NULL,
  area_km2          integer NOT NULL CHECK (area_km2 > 0),
  population        bigint CHECK (population > 0),
  population_note   text NOT NULL,
  languages         text NOT NULL,
  currency          text NOT NULL,
  independence_date date,
  independence_from text NOT NULL,
  summary           text NOT NULL,
  sections          jsonb NOT NULL DEFAULT '[]',
  facts             jsonb NOT NULL DEFAULT '[]',
  heritage          jsonb NOT NULL DEFAULT '{"total": 0, "sites": []}',
  search            tsvector NOT NULL
);
-- These lines update databases made before the longer country pages.
ALTER TABLE countries ADD COLUMN IF NOT EXISTS sections jsonb NOT NULL DEFAULT '[]';
ALTER TABLE countries ADD COLUMN IF NOT EXISTS facts jsonb NOT NULL DEFAULT '[]';
ALTER TABLE countries ADD COLUMN IF NOT EXISTS heritage jsonb NOT NULL DEFAULT '{"total": 0, "sites": []}';
CREATE INDEX IF NOT EXISTS countries_search ON countries USING gin (search);

CREATE TABLE IF NOT EXISTS country_events (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  iso    char(2) NOT NULL REFERENCES countries ON DELETE CASCADE,
  year   integer NOT NULL,
  title  text NOT NULL,
  body   text NOT NULL,
  search tsvector NOT NULL
);
CREATE INDEX IF NOT EXISTS country_events_iso ON country_events (iso, year);
CREATE INDEX IF NOT EXISTS country_events_search ON country_events USING gin (search);

-- History themes, kingdoms, people and community knowledge share one table.
-- A visitor's contribution is an entry that starts as 'pending'.
CREATE TABLE IF NOT EXISTS entries (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug         text NOT NULL UNIQUE,
  kind         text NOT NULL CHECK (kind IN ('history', 'state', 'person', 'knowledge')),
  title        text NOT NULL,
  start_year   integer,
  end_year     integer,
  summary      text NOT NULL,
  body         text NOT NULL,
  community    text,
  custodians   text,
  origin       text NOT NULL CHECK (origin IN ('library', 'community')),
  status       text NOT NULL CHECK (status IN ('pending', 'published', 'rejected', 'hidden')),
  submitted_by bigint REFERENCES users ON DELETE SET NULL,
  consent      boolean NOT NULL DEFAULT false,
  review_note  text,
  reviewed_by  bigint REFERENCES users ON DELETE SET NULL,
  reviewed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  search       tsvector NOT NULL,
  CHECK (end_year IS NULL OR start_year IS NULL OR end_year >= start_year),
  -- Knowledge always names its community, and a contributor must confirm permission to share it.
  CHECK (kind <> 'knowledge' OR community IS NOT NULL),
  CHECK (kind <> 'knowledge' OR origin = 'library' OR consent)
);
CREATE INDEX IF NOT EXISTS entries_list ON entries (status, kind, title);
CREATE INDEX IF NOT EXISTS entries_submitter ON entries (submitted_by);
CREATE INDEX IF NOT EXISTS entries_search ON entries USING gin (search);

CREATE TABLE IF NOT EXISTS entry_countries (
  entry_id bigint NOT NULL REFERENCES entries ON DELETE CASCADE,
  iso      char(2) NOT NULL REFERENCES countries,
  PRIMARY KEY (entry_id, iso)
);
CREATE INDEX IF NOT EXISTS entry_countries_iso ON entry_countries (iso);

CREATE TABLE IF NOT EXISTS sources (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id  bigint REFERENCES entries ON DELETE CASCADE,
  iso       char(2) REFERENCES countries ON DELETE CASCADE,
  title     text NOT NULL,
  publisher text NOT NULL,
  url       text CHECK (url ~ '^https?://'),
  CHECK (num_nonnulls(entry_id, iso) = 1)
);
CREATE INDEX IF NOT EXISTS sources_entry ON sources (entry_id);
CREATE INDEX IF NOT EXISTS sources_iso ON sources (iso);

CREATE TABLE IF NOT EXISTS books (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug          text NOT NULL UNIQUE,
  title         text NOT NULL,
  author        text NOT NULL,
  author_origin text CHECK (author_origin IN ('African', 'Diaspora')),
  year          integer NOT NULL,
  language      text NOT NULL,
  access        text NOT NULL CHECK (access IN ('public-domain', 'open-licence', 'free-online', 'library-only')),
  topics        text[] NOT NULL DEFAULT '{}',
  description   text NOT NULL,
  context       text,
  url           text NOT NULL CHECK (url ~ '^https?://'),
  search        tsvector NOT NULL
);
ALTER TABLE books ADD COLUMN IF NOT EXISTS cover text;
CREATE INDEX IF NOT EXISTS books_search ON books USING gin (search);

CREATE TABLE IF NOT EXISTS book_countries (
  book_id bigint NOT NULL REFERENCES books ON DELETE CASCADE,
  iso     char(2) NOT NULL REFERENCES countries,
  PRIMARY KEY (book_id, iso)
);
CREATE INDEX IF NOT EXISTS book_countries_iso ON book_countries (iso);

-- Full text, only for books in the public domain or under an open licence.
CREATE TABLE IF NOT EXISTS book_chapters (
  book_id  bigint NOT NULL REFERENCES books ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  title    text NOT NULL,
  body     text NOT NULL,
  PRIMARY KEY (book_id, position)
);

CREATE TABLE IF NOT EXISTS saved_items (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  entry_id   bigint REFERENCES entries ON DELETE CASCADE,
  book_id    bigint REFERENCES books ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(entry_id, book_id) = 1),
  UNIQUE (user_id, entry_id),
  UNIQUE (user_id, book_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id    bigint REFERENCES entries ON DELETE CASCADE,
  page        text NOT NULL,
  message     text NOT NULL,
  contact     text,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_open ON reports (created_at) WHERE resolved_at IS NULL;

-- The big catalogue: one row for each book Open Library files under Africa or one of its countries.
CREATE TABLE IF NOT EXISTS catalogue (
  id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key       text NOT NULL UNIQUE,
  title     text NOT NULL,
  author    text NOT NULL,
  year      integer,
  cover     integer,
  access    text NOT NULL CHECK (access IN ('read', 'borrow', 'find')),
  african   boolean NOT NULL,
  about     boolean NOT NULL, -- false when the place is only the setting
  editions  integer NOT NULL,
  languages text[] NOT NULL,
  countries text[] NOT NULL,
  search    tsvector NOT NULL
);
-- Set on books the server fetched by itself. The others come from content/catalogue.ndjson.gz.
ALTER TABLE catalogue ADD COLUMN IF NOT EXISTS added_at timestamptz;
-- The Internet Archive scan of a free book, looked up the first time someone opens it. Empty when there is none.
ALTER TABLE catalogue ADD COLUMN IF NOT EXISTS scan text;
CREATE INDEX IF NOT EXISTS catalogue_author ON catalogue (author);
CREATE INDEX IF NOT EXISTS catalogue_added ON catalogue (added_at DESC) WHERE added_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalogue_title ON catalogue (lower(title));
CREATE INDEX IF NOT EXISTS catalogue_countries ON catalogue USING gin (countries);
CREATE INDEX IF NOT EXISTS catalogue_search ON catalogue USING gin (search);
CREATE INDEX IF NOT EXISTS catalogue_read ON catalogue (african DESC, about DESC, (cover IS NULL), editions DESC, id) WHERE access = 'read';
CREATE INDEX IF NOT EXISTS catalogue_order ON catalogue (african DESC, about DESC, (cover IS NULL), editions DESC, id);

-- Covers for catalogue books that Open Library has no picture of. Empty when we looked and found none. Kept apart, so loading the catalogue again doesn't lose them.
CREATE TABLE IF NOT EXISTS catalogue_pictures (
  key text PRIMARY KEY,
  url text NOT NULL
);

-- What to ask Open Library about, and where the last visit stopped.
CREATE TABLE IF NOT EXISTS catalogue_topics (
  name       text PRIMARY KEY,
  next_page  integer NOT NULL DEFAULT 1,
  checked_at timestamptz
);

CREATE TABLE IF NOT EXISTS seed_state (
  id   boolean PRIMARY KEY DEFAULT true CHECK (id),
  hash text NOT NULL
);
ALTER TABLE seed_state ADD COLUMN IF NOT EXISTS catalogue_hash text;
