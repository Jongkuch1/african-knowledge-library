# Maktaba

**A free library of African history, books and community knowledge.** It covers all 54 countries, and every page names its sources. Maktaba is Swahili for library.

**Live site:** https://maktaba-cy3l.onrender.com

It runs on Render's free plan, so the first visit after a quiet spell can take about a minute.

![The home page, with a map of Africa and a search box](docs/screenshots/home.png)

## Contents

- [What's inside](#whats-inside)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Run it locally](#run-it-locally)
- [Tests and checks](#tests-and-checks)
- [Add or fix content](#add-or-fix-content)
- [API](#api)
- [Security](#security)
- [Deployment](#deployment)
- [Where the facts come from](#where-the-facts-come-from)
- [Known limits](#known-limits)

## What's inside

| Content | Amount |
| --- | --- |
| Countries, with facts and key dates | 54 countries, 614 dates |
| Kingdoms and empires | 14 |
| People | 66 |
| Community knowledge | 18 |
| Events that touched many countries | 10 |
| Books chosen and described by us | 37, of which 20 can be read in full on the site |
| Book catalogue | 176,701 published books from Open Library, and more as the server finds them |

## Features

- **A catalogue of 176,701 published books** about Africa and its 54 countries, with covers. Search it by title, writer or subject, or filter by country, language and whether you can read the book free online. Every book has its own page on the site, and 3,151 of them can be read for free right there. Those have a Read button on the cover.
- **Scanned books as easy text.** The reader shows the words of each scanned page as normal web text, with a picture of the printed page beside it. The words come from the Internet Archive's scan and aren't rewritten. The reader remembers the page where you stopped.
- **It fetches books by itself.** While the server is awake it asks Open Library one small question every 30 seconds, going through the 54 countries, Africa as a whole and a list of African writers. New books go into the catalogue and show under "Just added".
- **A map of Africa on the home page.** Beside it you can search for a book or choose a country. Free books, a person, a kingdom and a practice for the day, and a chart of how long each kingdom lasted are on the same page.
- **One timeline** from the first modern humans to this decade, with a filter for each region.
- **A book reader** for 20 books that are out of copyright, by writers such as Olaudah Equiano, Sol Plaatje and W. E. B. Du Bois. Other books link to a legal copy or to a page about them.
- **Notes on old books.** Some were written by colonial officers and missionaries. Those carry a warning that says who wrote them.
- **Search** across countries, dates, people, books and community knowledge. It ignores accents, so "sao tome" finds São Tomé.
- **Contributions from readers.** Anyone with an account can send a page. It stays hidden until an editor approves it, and every page needs at least one source.
- **Care with community knowledge.** Each page names the community it belongs to. A contributor must confirm that the community agreed to share it. Anyone can ask for a page to come down, without an account.
- **An editor area** to publish, reject with a reason, hide a page and answer reports.
- **Works on small phones**, down to 320 pixels wide, and with a keyboard only.

## Tech stack

| Layer | Tools |
| --- | --- |
| Language | TypeScript for the server, the website and the scripts |
| Frontend | React 19, React Router, Vite, plain CSS |
| Backend | Node.js 22, Express 5, Zod |
| Database | PostgreSQL with full-text search, written in plain SQL |
| Tests | Node's test runner and Supertest against a real database, run by GitHub Actions |

## Screenshots

The home page is at the top of this page. These are the other main pages.

| Books you can read on the site | One book |
| --- | --- |
| ![The free books, each with a Read button](docs/screenshots/books.png) | ![A book page with the Read this book button](docs/screenshots/book-page.png) |

| A country page | The countries map |
| --- | --- |
| ![Mali](docs/screenshots/country.png) | ![Map of Africa](docs/screenshots/countries.png) |

| The timeline | How long each kingdom lasted |
| --- | --- |
| ![Timeline](docs/screenshots/history.png) | ![Kingdoms as bars on a time line](docs/screenshots/kingdoms.png) |

A scanned book as easy text, with the printed page beside it:

![Reading Morocco That Was, with a picture of the page](docs/screenshots/scan-reader.png)

A book whose full text we keep:

![Reading Native Life in South Africa on the site](docs/screenshots/reader.png)

On a phone:

| Home | Free books | One book | Contributing |
| --- | --- | --- | --- |
| ![Home on a phone](docs/screenshots/phone-home.png) | ![Free books on a phone](docs/screenshots/phone-books.png) | ![A book page on a phone](docs/screenshots/phone-book.png) | ![Form on a phone](docs/screenshots/phone-contribute.png) |

## How it works

The content that comes with the library lives in JSON files under `content/`. When the server starts, it checks those files and copies them into PostgreSQL if they changed. What readers add goes straight to the database, and loading the files again never touches it.

```
content/     countries, entries, books, full book texts and the book catalogue
shared/      types used by both the server and the website
server/      Express API, SQL schema, login, content loading
client/      React website
scripts/     content checks, book import, catalogue, map drawing
tests/       API tests
```

Node 22 runs the TypeScript files directly, so the server has no build step.

## Run it locally

You need Node.js 22.18 or newer and PostgreSQL.

```bash
npm install
createdb maktaba
cp .env.example .env        # then set DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD
npm run build
node --env-file=.env server/src/index.ts
```

Open http://localhost:3000. Log in with the admin email and password to see the Review page.

To work on the website with live reload, keep the server running and start `npm run dev:client` in a second terminal.

| Variable | What it does |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. Required. |
| `DATABASE_SSL` | `true` if the database needs an encrypted connection |
| `DB_SCHEMA` | Keeps the tables in their own schema when apps share a database |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the first editor at startup |
| `FETCH_BOOKS` | `false` stops the server from fetching new books |
| `PORT` | 3000 by default |

## Tests and checks

```bash
createdb maktaba_test
npm test                 # API tests. They use the maktaba_test schema and delete it first.
npm run typecheck
npm run check:content    # checks every content file, no database needed
npm run check:sources    # opens the cited pages and lists years they don't mention
```

Set `TEST_DATABASE_URL` if your test database isn't at `localhost:5432`.

## Add or fix content

To fix a country, edit its file in `content/countries/`. People, kingdoms, community knowledge and shared events are in `content/entries.json`, and books are in `content/books.json`. Run `npm run check:content` when you're done, then restart the server.

To host the full text of a book from Project Gutenberg, set its `gutenbergId`, make sure its access is `public-domain` and run `npm run import:books`. A book that's still in copyright is refused.

`npm run build:catalogue` collects the book catalogue again from Open Library and writes `content/catalogue.ndjson.gz`. It takes about half an hour because it asks slowly, and a stopped run carries on where it was. The server loads the file into PostgreSQL once, after it has started. `content/african-writers.txt` lists the writers whose books come first.

## API

Everything is JSON under `/api`.

| Route | What it gives |
| --- | --- |
| `GET /home`, `GET /countries`, `GET /countries/:slug` | Countries |
| `GET /entries?kind=&country=&region=`, `GET /entries/:slug` | People, kingdoms, community knowledge, events |
| `GET /timeline?from=&to=&region=` | All dates in order |
| `GET /books?topic=&access=&country=&origin=`, `GET /books/:slug`, `GET /books/:slug/chapters/:n` | Books and full texts |
| `GET /catalogue?q=&country=&access=&language=&writer=&page=` | The book catalogue, 24 books a page |
| `GET /catalogue/:key`, `GET /catalogue/:key/pages?from=` | One book of the catalogue, and the words of a free one, ten pages at a time |
| `GET /catalogue/news` | How many books the server added by itself, and when it last looked |
| `GET /search?q=` | Search |
| `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `DELETE /me` | Accounts |
| `GET /saved`, `PUT` and `DELETE /saved/:type/:slug` | Saved pages |
| `POST /contributions`, `GET /contributions/mine`, `POST /reports` | Contributions and reports |
| `/admin/...` | Editor routes, closed to everyone else |

## Security

- Passwords are hashed with scrypt. Session tokens are random, sit in an httpOnly cookie, and only their SHA-256 hash is stored.
- The cookie is SameSite=Lax and the API only reads JSON bodies, which protects forms from other sites.
- All SQL uses parameters, and Zod checks all input.
- Login, contributions and reports are rate limited. Helmet sets the security headers.
- The website never inserts HTML from readers. Text is shown as text.

## Deployment

`render.yaml` describes a free web service on Render. It connects to a Postgres database called `portfolio-db` in the same workspace and keeps its tables in a schema called `maktaba`, so other apps can share that database. Render makes up the first editor's password, and you can read it on the service's Environment page. On the free plan the first visit after a quiet spell can take about a minute.

## Where the facts come from

Country pages cite the CIA World Factbook, BBC country profiles, Countries and Their Cultures, and news reports for recent years. Biographies, kingdoms and history cite Britannica, South African History Online, BlackPast, World History Encyclopedia, museums, universities and the Nobel Prize. Community knowledge cites UNESCO and FAO. Open wikis are not accepted as sources, and `npm run check:content` refuses them. Full book texts come from the public domain books on Project Gutenberg, with its name and licence text taken out as its terms ask. The book catalogue and most covers come from [Open Library](https://openlibrary.org), a project of the Internet Archive. Covers it doesn't have come from Google Books, looked up by ISBN or WorldCat number. Map outlines are from Natural Earth.

`npm run check:sources` looks for each year in the pages it cites. That catches a wrong date. It can't tell if the sentence around the date is right, so mistakes are still possible, and each page has a form to report them.

## Known limits

- A computer read the words of the scanned books, so some are wrong, mostly in old or badly printed ones. The picture of the page is the original.
- A catalogue book gets a Read button only when the Internet Archive has a free scan with a matching title, and the book is over 95 years old or its publisher gave it an open licence.
- The catalogue repeats what library records say, so a few books sit under the wrong country.
- Where nobody has put a cover online, the book gets a plain one with its title. The server looks for missing covers while it's awake and remembers what it found.
- Every country has a page with its history, people, economy and dates. It's still an introduction and not a full history.
- The site is in English only for now.
- Editors have to look at the Review page. The app doesn't send email, so a reader who forgets their password can't reset it yet.
- Books built around pictures link to the original, since the reader shows text only.

## License

The code is under the [MIT license](LICENSE). Books hosted here are in the public domain in the United States. Copyright rules differ, so check your own country's before you reuse one.
