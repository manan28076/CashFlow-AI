# CashFlow AI — Frontend

React, TypeScript, Vite, Tailwind CSS and Recharts power the public landing page and signed-in personal finance workspace.

## Local development

Use a Node.js version supported by Vite (22.12+ or 24+).

```bash
npm ci
npm run dev
```

Copy `.env.example` to `.env.local` and configure the API URL and Google OAuth client ID for your environment. Development defaults to `http://localhost:5000/api` (override with `VITE_DEV_API_URL`). Production uses `VITE_API_BASE_URL`. Never put server secrets in Vite environment variables: `VITE_*` values are exposed to the browser.

## Checks

```bash
npm run lint
npm run typecheck
npm run build
npm run preview
```

## Structure

- `src/pages/` — landing/authentication and lazy-loaded workspace routes
- `src/components/` — shared controls and feature-specific components
- `src/layouts/` — workspace navigation and common styling
- `src/contexts/`, `src/hooks/` — shared session, theme and audit state
- `src/services/` — API clients
- `src/types/`, `src/utils/` — shared types and helpers

The landing page handles both `/login` and `/register`. Legacy links to `/import` and `/categories` redirect to their respective transaction and account workspaces.
