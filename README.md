# Rural Health Triage Platform (Web MVP)

Monorepo layout:
- `apps/web`: React + Vite + Tailwind
- `apps/api`: Node + Express backend (triage + stubbed AI integration)

## Why monorepo
Shared types, shared docs, one CI pipeline, and faster local dev for an MVP.

## Quick start (local)

### Web
1. `cd apps/web`
2. `npm install`
3. `npm run dev`

### API
1. `cd apps/api`
2. `npm install`
3. `npm run dev`

API health check: `http://localhost:8000/health`

## Next milestones
- Firebase Auth (phone OTP) wiring
- Firestore schemas + security rules
- Gemini API integration for triage flow
- Doctor dashboard + consent flow
