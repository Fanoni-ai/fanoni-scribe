# UI design system — Untitled UI

After comparing shadcn/ui and Untitled UI side-by-side in this repo (preview pages at `/preview/uu-*`), we picked **Untitled UI** for the visual polish, richer component variants, and Figma kit parity.

---

## What's installed

| Layer | Choice | Notes |
|---|---|---|
| **Component library** | Untitled UI React | `npx untitledui@latest add <name>` to install. Free tier covers all base components; PRO ($349) adds 200+ page templates. |
| **CSS framework** | Tailwind v4 (`@tailwindcss/vite`) | No config file — uses `@theme` directive in `src/styles/theme.css`. |
| **Headless primitives** | React Aria Components | Adobe's a11y-first library; UU is built on top. |
| **Plugins** | `@tailwindcss/typography`, `tailwindcss-animate`, `tailwindcss-react-aria-components` | Wired in `src/styles/globals.css`. |
| **Icons** | `@untitledui/icons` | UU's matched icon set. |
| **Font** | Inter (system fallback) | Defined as `--font-body` / `--font-display` in `theme.css`. |
| **Design tokens** | UU's `theme.css` | Display sizes (`text-display-xs`…`text-display-2xl`), semantic colors (`text-primary`, `bg-secondary`, `bg-brand-solid`, `text-tertiary`), spacing scale derived from `--spacing`. |
| **Path alias** | `@/*` → `./src/*` | Set in both `tsconfig.json` and `vite.config.ts`. |
| **Utils** | `src/utils/cx.ts` (UU's classname helper) | UU uses `cx` instead of shadcn's `cn`. Don't mix. |

The legacy custom CSS (`src/styles/tokens.css` + `web.css` + `mobile.css`) is loaded AFTER `globals.css` so legacy components keep rendering until migrated.

---

## How to add new UU components

```sh
# Base components
npx untitledui@latest add modal table dropdown-menu tabs select

# Application components (sidebars, headers, etc)
npx untitledui@latest add -t application

# Pre-built example pages (PRO; requires `npx untitledui@latest login`)
npx untitledui@latest example login-split-quote-image-01
```

Browse the gallery at https://www.untitledui.com/components to see what's available.

---

## Preview routes (in the running app)

| URL | What |
|---|---|
| http://localhost:8088/preview/uu-signup | UU signup form with Input + Checkbox + Button |
| http://localhost:8088/preview/uu-login | UU login form with Forgot-password inline link + Google button |
| http://localhost:8088/signup | Hand-rolled (for comparison) |
| http://localhost:8088/login | Hand-rolled (for comparison) |

---

## Migration rollout (sequential PRs)

| # | PR scope | Status |
|---|---|---|
| 1 | **Bootstrap** — Tailwind v4 + UU init + base components + 2 preview routes (this PR) | In flight |
| 2 | Migrate auth screens (`/signup`, `/login`, `/forgot-password`, `/reset-password`, `/accept-invite`) | Queued |
| 3 | Migrate AdminPage (Tabs, Card, Table, Form) — includes the suppression list UI from PR #14 | Queued |
| 4 | Migrate TeamPage (bulk-invite UI, pending-invites table) | Queued |
| 5 | Migrate DashboardPage + WebShell sidebar (use UU's Application sidebar variants) | Queued |
| 6 | **Onboarding wizard** (PR 2 from `AUTH_AND_ONBOARDING_PLAN.md` — built UU from day 1) | Queued |
| 7 | Recording flow (Briefing → Consent → Record → Review) — long tail | Queued |
| 8 | Decommission legacy CSS (delete `tokens.css`, `mobile.css`, `web.css` once all pages migrated) | Final |

---

## Reference

- UU docs: https://www.untitledui.com/react
- UU components: https://www.untitledui.com/components
- UU CLI reference: https://www.untitledui.com/react/cli
- UU Figma kit (visual reference): https://www.figma.com/community/file/1020079203222518115
- React Aria Components: https://react-spectrum.adobe.com/react-aria/
