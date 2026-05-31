# Fanoni Scribe — UI Component & Design Inventory

A complete map of the current frontend for design hand-off: every screen,
reusable component, in-page building block, design token, and icon.

**Stack:** React 18 + TypeScript + Vite (PWA). **One responsive shell** — the
same routes adapt from desktop to mobile at ~1024 px (sidebar collapses to a
hamburger); there is no separate mobile app codebase. **Light + dark themes**
via CSS custom properties (see Design Tokens).

At a glance: **24 screens** · **14 reusable components** · **~80 in-page
building blocks** · **87 design tokens** · **28 icons**.

---

## 1. Screen / route map

| Area | Route | Screen |
|---|---|---|
| **Auth / public** | `/login` | Login |
| | `/signup` | Self-serve clinic signup (BAA gate) |
| | `/forgot-password` · `/reset-password` | Password recovery |
| | `/accept-invite` | Teammate accepts an invite |
| | `/baa` · `/privacy` | Legal pages |
| **Web shell** `/web/*` | `today` / Dashboard | KPIs, today's schedule, recent activity |
| | `visits` · `visits/:id` | Visit list · Visit detail (transcript ↔ SOAP) |
| | `visits/:id/setup` | Multi-party visit setup (declare participants) |
| | `visits/:id/consent` · `/record` · `/review` | Recording flow (web) |
| | `patients` · `patients/:id` | Patient list · Patient chart |
| | `team` | Team members + invites |
| | `analytics` | Analytics dashboard |
| | `admin` | Settings (tenant, pipeline, retention, consent, EHR, email, security, templates) |
| | `audit` | Audit log |
| **Mobile flow** | Worklist → Briefing → Consent → Record → Review → History | Phone-shaped recording journey (redirects to `/web` equivalents on desktop) |

---

## 2. Screens (pages)

### Web (`src/pages/web/`)
| Screen | Purpose | Notable sub-sections to design |
|---|---|---|
| **DashboardPage** | Home after login | `StatCard` KPI tiles, today's schedule, recent-activity feed |
| **VisitsPage** | List of visits | Status-filtered rows |
| **VisitDetailPage** | The core screen — audio + transcript + structured SOAP | Audio scrubber + waveform, two-pane transcript↔SOAP, clinical cards (see §4), Safety alerts panel, Evidence & guidelines card |
| **VisitSetupPage** | Declare who's in the room before recording | Participant rows (guardian / interpreter / nurse / family / other-provider), language picker |
| **PatientsPage** | Patient roster | Search + list |
| **PatientDetailPage** | Patient chart | Tabs: Overview, Visits, Meds, Family, Consent, Documents |
| **TeamPage** | Team management | Member list, `PendingInvites` table (resend/cancel), `Mini` stat tiles, Invite button |
| **AnalyticsPage** | Usage / performance | `Mini` metric tiles + chart body |
| **AdminPage** (Settings) | Tenant configuration | Tabs: Tenant, Pipeline, Retention, Consent, EHR, Email, Security, Templates; `DebouncedField`, `Row`, `VendorLogo` |
| **AuditLogPage** | Compliance audit trail | Filterable log table + CSV export |
| **SignupPage** | New clinic onboarding | Form + BAA-accept gate |
| **AcceptInvitePage** | Invitee sets password / joins | Token-validated form |
| **ForgotPasswordPage / ResetPasswordPage** | Password recovery | Form + `InvalidLink` state |
| **LegalPage** | BAA / Privacy | Long-form content |

### Mobile (`src/pages/mobile/`)
| Screen | Purpose | Notable sub-sections |
|---|---|---|
| **SplashPage** | Launch | Brand splash |
| **LoginPage** | Phone login | (shared auth) |
| **WorklistPage** | Today's patients on phone | Patient cards |
| **BriefingPage** | Pre-visit context | `TemplateSuggestPanel` (AI-suggested note template) |
| **ConsentPage** | Recording consent capture | `PatientCard`, `SignerStatusList`, `ConsentLine`, signature |
| **RecordingPage** | Live recording | `IdleView` / `ActiveView` / `ProgressView` / `DoneView` / `ErrorPanel`, `Waveform`, `LivePreviewPanel`, `SourceTab` (Record/Upload/Dictate), `MicIcon`/`StopIcon` |
| **ReviewPage** | Review + sign SOAP | `SoapBody`, `Section` |
| **HistoryPage** | Past visits | List |
| **StubPage** | Placeholder for not-yet-built routes | — |

---

## 3. Reusable components (`src/components/`)

| Component | What it is |
|---|---|
| **WebShell** | App frame — `Sidebar` (nav) + `Topbar`; the responsive container for all `/web` screens |
| **Brand** | `BrandMark` (logo glyph) + `Wordmark` |
| **Icon** | Single icon component, 28 glyphs (see §6) |
| **ThemeToggle** | Light/dark switch |
| **StatusBadge** | Visit status pill (in-progress / processing / draft / signed / error / cancelled) |
| **CitationBadge** | `[N]` chip that links a SOAP claim to the transcript utterance that grounds it (jump + flash) |
| **AsyncState** | The three standard states every data view reuses: `Loading`, `ErrorView`, `Empty` |
| **AudioUploadZone** | Drag/drop or pick a WAV/audio file |
| **SignaturePad** | Canvas signature capture (consent + sign) |
| **InviteModal** | Invite a teammate (email/name/role; `Field` sub-component) |
| **AmendModal** | HIPAA addendum editor (`NoteField`); edit a signed note with a reason |
| **AmendHistoryDrawer** | Revision history (`AmendmentEntry` rows) |
| **PatientEditSheet** | Edit-patient slide-over: `Section`, `Field`, `SelectField`, `ChipEditor` |
| **RequireAuth** | Route guard (redirect to /login) |

---

## 4. In-page building blocks worth designing as a system

These are defined inside pages today but are reusable patterns a designer should
formalize:

- **Clinical cards** (VisitDetailPage): `VitalsCard`, `MedsCard`, `AllergiesCard`,
  `SystemsCard`, `ListCard`, plus `ClinicalBundleSection`.
- **SOAP rendering**: `SoapSection`, `SoapList`, `SpeakerLegend`, `StrengthChip`
  (evidence strength: strong/moderate/weak/informational), `Banner`.
- **Safety**: `SafetyAlertsPanel` (red-flag / allergy-conflict / drug-interaction
  alerts, severity info/warning/critical).
- **Audio**: `AudioScrubberRow` + `Waveform`.
- **Stat tiles**: `StatCard` (dashboard), `Mini` (team/analytics), `Stat3` (patient).
- **Tab systems**: AdminPage tabs (8), PatientDetail tabs (6).
- **Form atoms** repeated across modals/sheets: `Field`, `SelectField`,
  `ChipEditor`, `DebouncedField`, `Row`, `Section`.

> Recommendation for the designer: these (cards, chips, stat tiles, tabs, form
> atoms, the three async states) are the highest-value things to standardize
> into a component library — they recur everywhere.

---

## 5. Design tokens (`src/styles/tokens.css`) — 87 total

**Brand:** `--brand-500/600/700/800/900`, `--brand-blue`, `--brand-blue-2`, `--brand-ink`, `--on-brand`
**Surfaces / backgrounds:** `--bg`, `--bg-2`, `--bg-3`, `--surface`, `--surface-2`, `--surface-3`, `--overlay`
**Text / foreground:** `--fg`, `--fg-2`, `--fg-3`, `--fg-4`, `--text`, `--text-2`, `--text-3`, `--text-4`
**Borders / lines:** `--border`, `--border-strong`, `--hair`, `--hair-2`, `--hairline`, `--ring`
**Blue scale:** `--blue-50/100/300/500/600/700`
**Sage (green) scale:** `--sage-50/100/500/700`
**Semantic status:** `--ok`/`--ok-soft`, `--success`/`--success-bg`, `--warn`/`--warn-soft`, `--warning`/`--warning-bg`, `--danger`/`--danger-bg`, `--err`/`--err-soft`, `--info-soft`, `--record`
**Clinical confidence:** `--conf-high`, `--conf-med`, `--conf-low` (the green/amber confidence dots on coded data)
**Radii:** `--r-1`…`--r-5`, `--r-pill`
**Spacing scale:** `--s-1`…`--s-10`
**Typography:** `--font-sans`, `--font-serif`, `--font-mono`
**Elevation:** `--shadow-1/2/3`
**Motion:** `--dur-fast/mid/slow`, `--ease-out`, `--ease-in-out`
**Layout:** `--content-max`, `--safe-top`, `--safe-bottom` (mobile safe areas)

Theme stylesheets: `tokens.css` (variables), `web.css` (desktop), `mobile.css`
(phone). Both light and dark are driven entirely by these tokens.

---

## 6. Icon set (`src/components/Icon.tsx`) — 28 glyphs

`Bell` `Check` `ChevD` `ChevL` `ChevR` `Clock` `Doc` `Edit` `Home` `Lock`
`LogOut` `Menu` `Mic` `Moon` `Pause` `Play` `Plus` `Search` `Send` `Settings`
`Shield` `Stop` `Sun` `Team` `Trend` `User` `Wave`

---

## 7. Design notes / semantics to preserve

- **Every data view has 3 states** — Loading / Error / Empty (`AsyncState`). Design all three.
- **Light + dark are first-class** — design both; everything is token-driven.
- **Confidence coloring is clinical, not decorative** — green = high confidence, amber = review-before-signing. Don't repurpose those hues.
- **Provenance badges** — coded items carry `✓ VERIFIED` (green, cross-verified) and `AWS` (amber, single-source) badges; citation chips `[N]` jump to the transcript.
- **Safety severity is a hierarchy** — info / warning / critical; a critical allergy conflict visually disables the Sign action.
- **Evidence strength chips** — strong / moderate / weak / informational (advisory styling, clearly "not a diagnosis").
- **The visit detail screen is the product's center of gravity** — most design effort should go there (audio + transcript + SOAP + safety + evidence in one view).
