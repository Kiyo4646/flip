# flip

Vote blind before you see the reveal.

A photo-first social app where everyday moments become crisp two-sided calls — **Verdict** polls and **Flip reveals** with server-isolated hidden answers, clapbacks, photo replies, and streak leaderboards.

## Stack

- **Frontend:** React + TypeScript + Vite (outputs to `dist/`)
- **Backend:** Node.js + Express (`server.js`) using `firebase-admin`
- **Database & Auth:** Firestore Enterprise (`flip-db` in `asia-south1`, project `imperial-shadow-75zxv`) + Firebase Auth (Google Sign-In)
- **AI Prompt Suggestions:** Optional Gemini (`gemini-3.5-flash-lite`, override via `GEMINI_MODEL`) via `GOOGLE_AI_STUDIO_KEY` or `GEMINI_API_KEY`, with curated topic-aware fallbacks

## Scripts

```bash
bun install        # install dependencies
npm run dev        # Vite dev server (proxies /api to :8080)
npm run build      # build frontend into dist/
npm start          # start Node/Express server (Cloud Run entrypoint)
npm run typecheck  # run tsc --noEmit
npm run lint:rules # lint firestore.rules with @firebase/eslint-plugin-security-rules
npm run seed       # idempotently seed showcase posts, secrets, and comments
```

## API Endpoints

- `GET /api/health` — liveness & database ID
- `GET /api/posts` — public feed read endpoint (zero PII, zero `flipSecrets`)
- `GET /api/posts/:postId` — single public post read endpoint
- `GET /api/posts/:postId/comments` — public comments and photo replies for a public post
- `POST /api/posts` *(auth)* — validates fields, creates `posts/{postId}` and server-only `flipSecrets/{postId}`
- `DELETE /api/posts/:postId` *(auth, owner)* — deletes post, secret, and associated comments
- `POST /api/posts/:postId/vote` *(auth)* — atomic one-vote-per-user transaction returning reveal, crowd split, and updated stats
- `POST /api/posts/:postId/comments` *(auth)* — atomically creates clapback/photo reply with server-derived identity and vote side, increments `commentsCount`, notifies poster
- `DELETE /api/comments/:commentId` *(auth, owner)* — atomically deletes comment and decrements `commentsCount`
- `POST /api/suggest-prompt` *(rate-limited 20/min/IP)* — Gemini or curated 2-button prompt suggestions
- `GET /f/:postId` — server-rendered OpenGraph blind-link preview

## Environment Variables

- `PORT` — HTTP port (default `8080`; binds `0.0.0.0` on Cloud Run when `K_SERVICE` is set, `127.0.0.1` locally)
- `GOOGLE_AI_STUDIO_KEY` or `GEMINI_API_KEY` — optional Gemini API key for prompt suggestions

## Firestore Collections

See [firebase-blueprint.json](firebase-blueprint.json) for full schemas:
`posts`, `flipSecrets` (server-only), `votes`, `comments`, `users`, `friendScores`, `activity`.
