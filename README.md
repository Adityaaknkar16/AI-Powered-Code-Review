# PR Pilot — Autonomous AI Pull Request Reviewer

<div align="center">

[![GitHub Repository](https://img.shields.io/badge/GitHub-Repository-181717?logo=github&logoColor=white)](https://github.com/Adityaaknkar16/AI-Powered-Code-Review.git)
[![React 19](https://img.shields.io/badge/Frontend-React_19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Express 4](https://img.shields.io/badge/Backend-Express_4.19-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Octokit Rest](https://img.shields.io/badge/GitHub_API-Octokit_Rest_20-black?logo=github)](https://github.com/octokit/rest.js)
[![Vite 8](https://img.shields.io/badge/Bundler-Vite_8-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Styling-Tailwind_CSS_v4-38B2AC?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MongoDB](https://img.shields.io/badge/Database-MongoDB-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

<p align="center">
  <b>Automated, security-hardened pull request code reviews powered by Google Gemini and GitHub Apps.</b><br>
  Analyzes unified git diffs line-by-line for bugs, security vulnerabilities, performance issues, and style violations, posts structured feedback on GitHub Pull Requests, and encrypts sensitive metadata at rest.
</p>

[Key Features](#key-features) | [Architecture](#system-architecture) | [Project Structure](#project-structure) | [Quick Start](#quick-start-guide) | [Environment Variables](#environment-variables) | [GitHub App Setup](#github-app--deployment-setup) | [API Reference](#api-endpoints)

</div>

---

## Overview

**PR Pilot** is a full-stack AI code review application built with **Node.js / Express**, **MongoDB / Mongoose**, **Google GenAI (`@google/genai`)**, **GitHub Octokit (`@octokit/rest`)**, and **React 19 / Vite 8 / Redux Toolkit**.

It integrates with GitHub via signed App webhooks to inspect `opened` and `synchronize` pull requests automatically, and also provides an interactive **Web Dashboard** for testing raw diffs in real time (**AI Playground**), simulating PR reviews, configuring per-repository severity/focus filters, and auditing past findings. Sensitive database records are encrypted at rest with **AES-256-GCM**, and secrets in code diffs are redacted before reaching external AI APIs or logs.

---

## Key Features

### 1. Automated GitHub App & Webhook Pipeline
- Verifies incoming GitHub webhooks using raw-body **HMAC-SHA256** signatures (`x-hub-signature-256`) and constant-time comparison (`crypto.timingSafeEqual`).
- Returns `202 Accepted` immediately and processes `installation.created` and `pull_request` (`opened`, `synchronize`) events asynchronously.
- Authenticates as the GitHub App installation (`RS256` JWT via `jsonwebtoken` -> installation access token via `@octokit/rest`), retrieves up to `100` changed files (`octokit.pulls.listFiles`), evaluates newly added diff lines (`+`), filters findings by repository `minSeverity`, and posts inline PR review comments (`event: 'COMMENT'`).
- Automatically falls back to a consolidated PR review summary comment if GitHub rejects line coordinates with HTTP `422`.

### 2. Multi-Model Gemini Inspection Engine
- Built on the official `@google/genai` SDK with strict JSON schema output (`REVIEW_RESPONSE_SCHEMA` requiring `file`, `line`, `severity`, `comment`) and automatic schema-less fallback retry if a model rejects `responseJsonSchema` (`400`).
- Configurable primary model via `GEMINI_MODEL` plus ordered failover chain:
  `gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-3.8-flash` -> `gemini-3-flash-preview`.
- Retries transient/rate errors (`429`, `500`, `502`, `503`, `504`) up to 2 attempts per model with `800–1149ms` jittered backoff and a `25s` timeout.

### 3. Security, Encryption at Rest & Secret Hygiene
- **AES-256-GCM Field Encryption**: Encrypts sensitive strings in `User`, `ConnectedRepo`, and `Review` documents (GitHub OAuth `accessToken`, usernames, emails, avatar URLs, repository names/owners, PR titles/URLs/SHAs/authors/error details, and inline review comments) using random 12-byte IVs and 16-byte authentication tags (`enc:v1:...`).
- **HKDF-SHA256 & Blind Indexing**: Uses HKDF-SHA256 domain separation between the AES encryption key and an HMAC-SHA256 blind-index key (`githubIdHash`, `usernameHash`, `nameHash`, `ownerHash`) for encrypted equality queries without storing plaintext identifiers. Includes startup legacy migration (`migrateLegacyUnencryptedData`).
- **Pre-AI & Log Secret Redaction**: `redactSecrets()` scrubs PEM private keys, DB connection string credentials, GitHub tokens (`gh*`, `github_pat_*`), Google API keys (`AIza*`, `AQ.*`), AWS access keys (`AKIA*`, `ASIA*`), Stripe/Slack/OpenAI API keys, JWT tokens, and hardcoded secret literals before sending diffs to Gemini or printing error messages—while prompting Gemini to still flag `[REDACTED_*]` credentials as `high` severity.
- **API Hardening**: Salted `scrypt` (`crypto.scryptSync` + `timingSafeEqual`) workspace password verification, strict CORS origin allowlisting, IP rate limiters (`30` auth requests / `15` min, `40` AI requests / `15` min), and security headers (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on `/api/*`, `HSTS` in production).

### 4. Interactive React 19 Dashboard
- **AI Diff Playground & Universal Dropzone**: Paste raw code or unified patches, drag-and-drop source/diff files (`Ctrl+O` file picker, `Ctrl+V` clipboard paste), automatically convert plain snippets into unified diffs (`normalizeToUnifiedDiff`), load 3 built-in vulnerability presets (`SQL Injection`, `Weak Auth Check`, `N+1 Query Loop`), analyze diffs up to `200KB`, and copy Markdown reports.
- **Dual Authentication**: Supports **GitHub OAuth 2.0** (when `VITE_GITHUB_CLIENT_ID` is configured) and password-protected **Workspace Sign-In** (`/api/auth/dev-login`, toggleable off in production via `ALLOW_DEV_LOGIN=false`). Both issue `24h` JWTs verified via `/api/auth/me`.
- **Repository & Rule Management**: Per-user isolated repositories (`owner/repo`), active/paused webhook toggles, focus modes (`full`, `security`, `performance`, `style`), minimum severity filters (`low`, `medium`, `high`), cascading deletes, and one-click simulated PR reviews (`POST /api/repos/:id/reviews/simulate`) that run live Gemini analysis on representative sample patches.
- **Review Archives, Audit Viewer & Command Palette**: Filter PR findings by file, severity, or keyword; inspect code/Markdown formatted comments; copy individual findings or full review reports; monitor aggregate review count and turnaround time; toggle Dark/Light themes; and navigate quickly via `Ctrl+K` (`CommandPaletteModal`).

---

## System Architecture

```mermaid
flowchart TD
    subgraph GitHub ["GitHub Platform"]
        PR["Developer Opens / Updates PR"]
        GH_WH["GitHub Webhook Event"]
        GH_OAUTH["GitHub OAuth 2.0"]
        PR_COMMENT["Inline PR Review Comments"]
    end

    subgraph Backend ["Backend API (Node.js + Express :5000)"]
        WH_RECV["POST /api/webhooks/github (HMAC Verified)"]
        AUTH["Auth & Rate Limiter + scrypt / JWT"]
        CRYPTO["cryptoService.js (AES-256-GCM / HKDF / redactSecrets)"]
        OCTO["githubService.js (@octokit/rest)"]
        GEMINI["geminiService.js (@google/genai Multi-Model Failover)"]
        REST["REST Controllers (server.js)"]
        DB[("MongoDB (User, ConnectedRepo, Review)")]
    end

    subgraph Frontend ["Dashboard (React 19 + Vite + Redux Toolkit)"]
        LOGIN["Login (OAuth + Workspace Auth)"]
        HOME["Home Dropzone & Repo Manager (RepoList)"]
        PLAY["AI Diff Playground"]
        AUDIT["Review List & Line Audit Detail"]
    end

    PR --> GH_WH
    GH_WH --> WH_RECV
    WH_RECV --> OCTO
    OCTO --> GEMINI
    GEMINI --> CRYPTO
    CRYPTO <--> DB
    GEMINI --> PR_COMMENT
    PR_COMMENT --> PR

    LOGIN <--> GH_OAUTH
    LOGIN <--> AUTH
    Frontend <--> REST
    REST <--> GEMINI
    REST <--> CRYPTO
```

---

## Project Structure

```text
PR Agent/
├── backend/
│   ├── server.js                  # Express server, middleware, rate limiters, auth, webhooks & REST API
│   ├── geminiService.js           # Google Gemini client, JSON schema enforcement & model failover
│   ├── githubService.js           # GitHub App JWT auth, PR patch fetcher & inline review poster
│   ├── cryptoService.js           # AES-256-GCM, HKDF-SHA256, HMAC blind indexing, scrypt & redaction
│   ├── models.js                  # Mongoose schemas (User, ConnectedRepo, Review) + startup migration
│   ├── .env.example               # Backend environment variable template
│   └── package.json               # Backend manifest (Express, Mongoose, @google/genai, Octokit, JWT)
├── frontend/
│   ├── public/
│   │   ├── _redirects             # Netlify SPA fallback rule
│   │   └── favicon.svg            # App icon
│   ├── src/
│   │   ├── components/
│   │   │   ├── CommandPaletteModal.jsx  # Ctrl+K global navigation & search modal
│   │   │   ├── CommentCard.jsx          # Line-level severity badge, Markdown renderer & copy action
│   │   │   ├── Layout.jsx               # Top bar, collapsible sidebar, shortcuts & API health check
│   │   │   ├── Login.jsx                # GitHub OAuth & encrypted workspace sign-in form
│   │   │   ├── Playground.jsx           # Interactive diff/file analyzer with sample presets
│   │   │   ├── RepoCard.jsx             # Repo toggle, Test Review trigger & rules drawer
│   │   │   ├── ReviewRow.jsx            # Pull request review summary row
│   │   │   └── StatsSummary.jsx         # Aggregate KPI cards
│   │   ├── contexts/
│   │   │   ├── ThemeContext.jsx         # Dark / Light mode persistence
│   │   │   └── WorkspaceContext.jsx     # Dropzone diff staging & connect-drawer triggers
│   │   ├── pages/
│   │   │   ├── RepoList.jsx             # Home dashboard, dropzone, repo CRUD & activity tabs
│   │   │   ├── ReviewList.jsx           # Per-repository PR history & simulation view
│   │   │   └── ReviewDetail.jsx         # Detailed PR audit broken down by file & severity
│   │   ├── store/
│   │   │   ├── index.js                 # Redux Toolkit store
│   │   │   ├── authSlice.js             # Auth/session token state
│   │   │   ├── repoSlice.js             # Repository list state
│   │   │   └── reviewSlice.js           # Review history, detail & metrics state
│   │   ├── api.js                       # Authenticated Fetch wrapper for REST API endpoints
│   │   ├── App.jsx                      # React Router routes & startup token check
│   │   ├── index.css                    # Tailwind CSS v4 imports & theme design tokens
│   │   └── main.jsx                     # React 19 root mount
│   ├── index.html
│   ├── .env.example                     # Frontend environment variable template
│   ├── .oxlintrc.json                   # Oxlint rules
│   ├── postcss.config.js                # PostCSS + @tailwindcss/postcss + autoprefixer
│   ├── vercel.json                      # Vercel SPA rewrite configuration
│   ├── vite.config.js                   # Vite + @vitejs/plugin-react configuration
│   └── package.json                     # Frontend manifest (React 19, Redux Toolkit, Tailwind v4, Vite 8)
├── LICENSE                              # MIT License
└── README.md
```

---

## Quick Start Guide

### Prerequisites
- **Node.js** `v18+` (uses `crypto.hkdfSync` and `crypto.randomUUID`)
- **MongoDB** (local daemon or [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster)
- **Google Gemini API Key** ([Google AI Studio](https://aistudio.google.com/app/apikey))
- **GitHub App Credentials** *(optional for AI Playground & Workspace mode; required for GitHub OAuth & live PR webhooks)*

### 1. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Generate cryptographic keys for `JWT_SECRET` and `ENCRYPTION_KEY` (64 hex chars / 32 bytes):

```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

Edit `backend/.env` with your `MONGO_URI`, `JWT_SECRET`, `ENCRYPTION_KEY`, and `GEMINI_API_KEY`, then start the server:

```bash
npm run dev    # development (nodemon server.js)
# or:
npm start      # production (node server.js)
```

Verify health at `http://localhost:5000/api/health`. Startup aborts immediately if `JWT_SECRET` is missing or left at its placeholder value (and in `NODE_ENV=production`, startup also requires a dedicated 32-byte `ENCRYPTION_KEY`).

### 2. Frontend Setup

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Vite starts on `http://localhost:5173` (or `5174` if `5173` is in use). Additional frontend scripts:

```bash
npm run lint     # run oxlint
npm run build    # build production bundle to dist/
npm run preview  # preview production build locally
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Description | Default / Example |
| :--- | :---: | :--- | :--- |
| `PORT` | No | Express server listening port | `5000` |
| `NODE_ENV` | No | `development` or `production` (enforces `ENCRYPTION_KEY`, strict CORS, HSTS, redacted 500 errors) | `development` |
| `MONGO_URI` | Yes (or local Mongo) | MongoDB connection string (Atlas or local) | `mongodb://localhost:27017/ai_pr_bot` |
| `JWT_SECRET` | Yes | Signing secret for 24h user session JWTs | Non-placeholder secret string |
| `ENCRYPTION_KEY` | Yes in prod | 32-byte key (64 hex chars, 32-byte base64, or passphrase) for AES-256-GCM & HKDF; falls back to `JWT_SECRET` in dev only | 64-char hex string |
| `ALLOW_DEV_LOGIN` | No | Set to `false` in production to disable `/api/auth/dev-login` workspace auth | Enabled unless `'false'` |
| `CLIENT_URL` | No (Yes in prod) | Comma-separated allowed CORS origins (`localhost`/`127.0.0.1` auto-allowed in non-prod) | `http://localhost:5173,http://localhost:5174,http://localhost:3000` |
| `GEMINI_API_KEY` | Yes (for AI) | Google Gemini API key | `your_gemini_api_key_here` |
| `GEMINI_MODEL` | No | Preferred Gemini model prepended to failover chain | `gemini-4-hydrogen` |
| `GITHUB_APP_ID` | For webhooks | GitHub App numeric ID | `123456` |
| `GITHUB_CLIENT_ID` | For OAuth | GitHub App / OAuth Client ID | `your_github_client_id` |
| `GITHUB_CLIENT_SECRET` | For OAuth | GitHub App / OAuth Client Secret | `your_github_client_secret` |
| `GITHUB_WEBHOOK_SECRET` | For webhooks | Webhook HMAC-SHA256 signing secret | `your_webhook_secret` |
| `GITHUB_PRIVATE_KEY` | For webhooks | GitHub App RSA private key (supports `\n` escapes) | `"-----BEGIN RSA PRIVATE KEY-----\n..."` |

### Frontend (`frontend/.env`)

| Variable | Required | Description | Default |
| :--- | :---: | :--- | :--- |
| `VITE_BACKEND_URL` | No | Backend API base URL (without `/api`) | `http://localhost:5000` |
| `VITE_GITHUB_CLIENT_ID` | For OAuth button | GitHub OAuth Client ID; when omitted or left as placeholder, the UI hides GitHub OAuth and uses Workspace Sign-In | `your_github_oauth_client_id_here` |

---

## GitHub App & Deployment Setup

### Creating a GitHub App (for OAuth & Automated PR Comments)
1. In GitHub **Settings -> Developer settings -> GitHub Apps -> New GitHub App**:
   - **Homepage URL**: Your deployed frontend URL (or `http://localhost:5173` locally).
   - **Redirect URI**: Exact frontend origin (`https://your-frontend.vercel.app` or `http://localhost:5173`) since `Login.jsx` sends `redirect_uri=${window.location.origin}`.
   - **Webhook**: Check **Active**, set **Webhook URL** to `https://your-backend-host/api/webhooks/github`, and generate a strong **Webhook Secret**.
   - **Repository Permissions**: `Pull requests` (**Read & write**), `Contents` (**Read-only**), `Metadata` (**Read-only**).
   - **Subscribe to events**: Check **Pull request** (and installation events are sent automatically when installed).
2. Generate and download the **Private Key (`.pem`)**, copy the **App ID**, **Client ID**, and generate a **Client Secret**, then populate `backend/.env` and `frontend/.env` (`VITE_GITHUB_CLIENT_ID`).

### Deployment Notes
- **Frontend**: Configured for **Vercel** ([frontend/vercel.json](frontend/vercel.json)) and **Netlify** ([frontend/public/_redirects](frontend/public/_redirects)) with SPA rewrites. Set `VITE_BACKEND_URL` to your deployed backend URL during build.
- **Backend**: Deploy `backend/` to any Node.js host (`npm start`). Set `NODE_ENV=production`, `CLIENT_URL` (exact frontend origin), `ENCRYPTION_KEY`, `JWT_SECRET`, `MONGO_URI`, `GEMINI_API_KEY`, and your GitHub App variables. Note: Rate limiters are stored in-memory (`Map`), suitable for single-instance deployments.

---

## API Endpoints

| Method | Endpoint | Description | Auth / Middleware |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Basic API service banner | Public |
| `GET` | `/api/health` | Uptime, timestamp, and MongoDB connection state | Public |
| `POST` | `/api/webhooks/github` | Receives `installation.created` & `pull_request` (`opened`/`synchronize`) events | GitHub HMAC-SHA256 (`1mb` raw JSON) |
| `POST` | `/api/auth/github` | Exchanges GitHub OAuth `code` for user record & 24h JWT | `authLimiter` (30 / 15m) |
| `POST` | `/api/auth/dev-login` | Local workspace sign-in/register with salted `scrypt` password | `authLimiter`; disabled if `ALLOW_DEV_LOGIN=false` |
| `GET` | `/api/auth/me` | Verifies JWT and returns decrypted user profile | Bearer JWT |
| `GET` | `/api/repos` | Lists connected repos and review counts for authenticated user | Bearer JWT |
| `POST` | `/api/repos` | Registers `owner/repo` (or claims matching unclaimed webhook repo) | Bearer JWT |
| `PUT` | `/api/repos/:id/settings` | Updates `reviewFocus`, `minSeverity`, `isActive` *(plus reserved `autoApprove` field)* | Bearer JWT |
| `DELETE` | `/api/repos/:id` | Disconnects repo and deletes its associated reviews | Bearer JWT |
| `POST` | `/api/reviews/test-diff` | Runs live Gemini review on submitted diff text (`200KB` max) | Bearer JWT + `aiLimiter` (40 / 15m) |
| `POST` | `/api/repos/:id/reviews/simulate` | Creates synthetic PR metadata and runs live Gemini review on sample patches | Bearer JWT + `aiLimiter` (40 / 15m) |
| `GET` | `/api/reviews` | Lists decrypted reviews across the user's connected repositories | Bearer JWT |
| `GET` | `/api/reviews/:id` | Returns decrypted line-by-line review comments for one PR review | Bearer JWT |
| `GET` | `/api/stats` | Returns total completed reviews, mean turnaround time (s), and severity counts | Bearer JWT |

> **Note on `autoApprove`:** `ConnectedRepo.settings.autoApprove` exists in the Mongoose schema and `PUT /api/repos/:id/settings`, but automated PR comments currently always submit `event: 'COMMENT'` via GitHub Apps and no UI toggle is wired for auto-approval.

---

## Troubleshooting

- **`JWT_SECRET is missing or set to placeholder` on startup**: Generate a real random secret in `backend/.env` before running `npm run dev` or `npm start`.
- **Webhook endpoint returns `503 Webhook secret is not configured`**: Replace placeholder `GITHUB_WEBHOOK_SECRET` in `backend/.env` with your GitHub App's webhook secret.
- **GitHub OAuth button not visible on login**: `frontend/.env` still has placeholder or empty `VITE_GITHUB_CLIENT_ID`; workspace username/password login remains available unless `ALLOW_DEV_LOGIN=false`.
- **Gemini `401` / `503` errors**: Verify `GEMINI_API_KEY` in `backend/.env` is valid. Temporary `503` spikes trigger automatic retry and model failover across `DEFAULT_MODEL_CHAIN`.
- **CORS blocked in production**: Ensure backend `CLIENT_URL` exactly matches the deployed frontend origin (including `https://`, no trailing slash).

---

## License

Distributed under the **MIT License**. See [LICENSE](LICENSE).
