# Fanoni Scribe (codename: Larchat)

> Clinical AI notes — design implementation. 10 screens, pixel-faithful to the Claude-Design source.

## What this is

A runnable React + TypeScript implementation of the **Larchat** product design — a clinical AI scribe with 10 screens covering the full visit workflow. **Design only — no backend wired.** All data is mock.

## Run it

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. Click through all 10 screens via the left sidebar.

## Build it

```bash
npm run build
```

Outputs to `dist/`.

## What's here

```
fanoni-scribe/
├── index.html              ← Google Fonts (Inter Tight, Source Serif Pro, JetBrains Mono)
├── src/
│   ├── main.tsx            ← entry; merges all 10 screens, mounts <App>
│   ├── tokens.tsx          ← design tokens (colors, fonts, Icon set, Wordmark, Avatar, Tag)
│   ├── AppShell.tsx        ← sidebar nav + screen switcher
│   ├── Screens15.tsx       ← Worklist, Briefing, Recording, Draft, Visit DX
│   └── Screens610.tsx      ← Code Review, Send, States, Settings (9 tabs), Admin
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## The 10 screens

| # | Screen | What it shows |
|---|---|---|
| 1 | **Worklist** | Day view with status tags, AI brief stats, click rows to drill in |
| 2 | **Pre-visit briefing** | 30-sec serif AI brief, open HCC opportunities, recent labs, meds, last visit, care gaps |
| 3 | **Live recording** | Split view: live transcript + right rail with AI surfacing diagnoses (pending / confirmed / listening / queued states) |
| 4 | **Draft review** | Note with citations linking back to transcript timestamps, AI suggestions panel with confidence scores |
| 5 | **Visit DX audit** | RAF impact strip, MEAT criteria grid per code, flagged codes called out |
| 6 | **Code review modal** | Deep-dive on a flagged HCC, MEAT criteria current state, three resolution paths |
| 7 | **Sign & send** | Pre-flight checklist, EHR destination, signing method |
| 8 | **Empty / error / offline states** | 9 edge cases (no visits, mic denied, offline, EHR lost, low confidence, new patient, regenerating, code rejected, all-done) |
| 9 | **Settings** | 9 tabs: Profile, Templates, Specialty, Voice, AI behavior, EHR, Team, Security, Billing |
| 10 | **Compliance dashboard** | KPIs, charting time saved chart, top RAF contributors, flagged-codes queue |

## Design system (from `tokens.tsx`)

- **Colors:** warm-cream palette · accent `#C8442C` · semantic ok/warn/err/info
- **Fonts:** Inter Tight (UI), Source Serif Pro (headlines), JetBrains Mono (data)
- **Components:** `Icon`, `Wordmark`, `Avatar`, `Tag`, plus per-screen primitives
- **Frame:** 1440 × 900 fixed canvas, design-prototype style

## What's NOT here yet

This is **design-only**. Everything is hardcoded mock data. The next steps to make it functional:

1. **Replace mock data with real API calls** — point the data sources at:
   - Audio transcription → Scriberr engine (or Whisper)
   - Clinical intelligence (ICD-10 coding, drug checks, HCC suggestions) → Fanoni MCP
   - FHIR data (patient, encounter, claim) → Azure FHIR Service / Medplum
2. **Wire authentication** — SMART-on-FHIR / OIDC
3. **Add real EHR push** — FHIR `Composition` + `DocumentReference` writes
4. **Migrate to design system** (later) — replace inline styles with Tailwind + shadcn if desired
5. **Responsive layout** — current design is desktop-only at 1440×900

## Origin

Ported from a Claude Design (`claude.ai/design`) bundle. Original prototype was HTML + Babel-standalone JSX with `window` globals; this implementation converts it to ES modules + TypeScript while preserving every visual detail.

## License

Proprietary. Do not redistribute outside the team.
