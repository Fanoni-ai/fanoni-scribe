/* Validated environment. Fail fast on misconfiguration so production
 * surprises happen at boot, not under traffic.
 */
import { z } from 'zod';
import 'dotenv/config';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().positive().default(3001),

  DATABASE_URL: z.string().url(),

  JWT_ACCESS_SECRET:  z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  JWT_ACCESS_TTL:     z.string().default('15m'),
  JWT_REFRESH_TTL:    z.string().default('14d'),

  // Comma-separated list of allowed origins (e.g. "http://localhost:8088,http://host.docker.internal:8088").
  FRONTEND_ORIGIN: z.string().min(1).transform((s) =>
    s.split(',').map((o) => o.trim()).filter(Boolean),
  ),

  STORAGE_DRIVER: z.enum(['local', 'gcs', 's3']).default('local'),
  STORAGE_PATH:   z.string().default('/data/audio'),
  // Required when STORAGE_DRIVER=gcs:
  GCS_BUCKET:     z.string().optional(),

  // Google Generative AI — runs two steps of the 3-step pipeline:
  //   1. audio → transcript     (Gemini Pro, multimodal)
  //   2. transcript → structured clinical JSON (Gemini Pro w/ responseSchema)
  //
  // Two modes:
  //   • Dev (default):   public generativelanguage endpoint via GOOGLE_AI_API_KEY
  //   • Production:      Vertex AI on Google Cloud (BAA-eligible)
  //                      → set GOOGLE_GENAI_VERTEX=true + GOOGLE_CLOUD_PROJECT
  //                        + GOOGLE_CLOUD_LOCATION + GOOGLE_APPLICATION_CREDENTIALS
  GOOGLE_AI_API_KEY:        z.string().optional(),
  // Literal "true" turns Vertex AI on. Anything else (incl. "false") keeps it off.
  GOOGLE_GENAI_VERTEX:      z.string().optional().transform((v) => v === 'true' || v === '1'),
  GOOGLE_CLOUD_PROJECT:     z.string().optional(),
  GOOGLE_CLOUD_LOCATION:    z.string().default('us-central1'),
  /* Vertex location for GEMINI calls specifically. The Gemini 3.x models
   * we run (gemini-3.1-pro-preview, gemini-3.5-flash) are served ONLY from
   * the `global` endpoint — probing us-central1 returns 404 (verified
   * 2026-06-09). Deploy scripts 09/10 set GEMINI_LOCATION=global; this
   * default falls back to GOOGLE_CLOUD_LOCATION only as a safety net (local
   * dev uses the public GOOGLE_AI_API_KEY endpoint, where location is
   * irrelevant). FHIR/GCS residency is unaffected (separate services). */
  GEMINI_LOCATION:          z.string().optional(),
  GEMINI_PRO_MODEL:         z.string().default('gemini-3.1-pro-preview'),
  GEMINI_FLASH_MODEL:       z.string().default('gemini-3.5-flash'),

  // Step 3 (ICD-10 + E/M) provider.
  //  • 'gemini' (default) → Gemini Flash. Cheap, fast, single provider.
  //  • 'claude' → Anthropic Sonnet. Marginally stronger reasoning, costs more,
  //    requires a separate BAA.
  ICD10_PROVIDER:      z.enum(['gemini', 'claude']).default('gemini'),

  // Anthropic — only needed if ICD10_PROVIDER=claude.
  ANTHROPIC_API_KEY:   z.string().optional(),
  ANTHROPIC_MODEL:     z.string().default('claude-sonnet-4-5'),

  // AWS Comprehend Medical augment for step 3 ICD-10. When enabled, the
  // pipeline runs InferICD10CM on the HPI+assessment+plan text and merges
  // its high-confidence codes into the SOAP alongside the LLM's codes.
  // Codes already returned by the LLM are deduplicated; new high-confidence
  // codes from Comprehend are added. Cross-vendor agreement is a stronger
  // signal than either alone — and Comprehend is purpose-built for ICD-10.
  // Requires: AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY + AWS_REGION on a
  // HIPAA-eligible AWS account. Comprehend Medical is HIPAA-eligible in
  // us-east-1/2, us-west-2, eu-west-2, ap-southeast-2, ca-central-1.
  ICD10_AUGMENT_AWS:   z.string().optional().transform((v) => v === 'true' || v === '1'),
  /* Minimum InferICD10CM confidence to merge or count as agreement. Range
   * 0-1. Empirically:
   *   0.7 — too strict. Comprehend rarely scored above this even on clear
   *         matches; cross-vendor agreement almost never registered.
   *   0.5 — better. Caught common chronic conditions but missed I10/I48 at
   *         0.48 in real clinical text.
   *   0.45 (current default) — catches the long-tail of common diagnoses
   *         (HTN, afib, CAD) that score in the 0.45-0.55 range while still
   *         excluding the truly noisy candidates Comprehend ranks below 0.4.
   *   With the attribute-boost in inferIcd10Cm (laterality / acuity), even
   *   low-score candidates can be promoted if they match the entity's
   *   DIRECTION or QUALITY attributes — see preferAttributeMatchedCode. */
  ICD10_AUGMENT_AWS_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.45),

  // Evidence layer (Step 3.5) — when on, a Gemini Flash call reads the
  // documented Assessment + Plan + problem list and emits guideline-concordant,
  // literature-cited suggestions. ADVISORY ONLY — never auto-applied to the
  // note (preserves the non-diagnostic / not-a-medical-device posture). Off by
  // default: one Flash call per visit (~7-13 s measured against AI Studio Flash
  // in dev), fired concurrently with the coding step so the net critical-path
  // add is smaller. Fails soft.
  EVIDENCE_SUGGESTIONS: z.string().optional().transform((v) => v === 'true' || v === '1'),

  // GCP Healthcare API FHIR Store (BAA-eligible). When FHIR_BACKEND is
  // 'fhir-store' or 'both', the pipeline writes resources to:
  //   projects/{GOOGLE_CLOUD_PROJECT}/locations/{GOOGLE_CLOUD_LOCATION}
  //   /datasets/{GCP_FHIR_DATASET}/fhirStores/{GCP_FHIR_STORE}/fhir
  GCP_FHIR_DATASET:    z.string().optional(),
  GCP_FHIR_STORE:      z.string().optional(),
  FHIR_BACKEND:        z.enum(['postgres', 'fhir-store', 'both']).default('postgres'),

  // Redis for the BullMQ transcribe queue. When unset, /transcribe runs
  // the 3-step pipeline inline (dev fallback). When set, /transcribe enqueues
  // and a separate worker container drains.
  REDIS_URL:           z.string().optional(),
  WORKER_CONCURRENCY:  z.coerce.number().int().min(1).max(32).default(2),

  // Fanoni EHR FHIR base URL — used by the SSO endpoint to validate the
  // doctor's EHR session token via OIDC /oauth2/userinfo. Optional; if unset,
  // /api/auth/sso/ehr returns 503. Empty string is treated as "not set" —
  // docker-compose passes `${EHR_FHIR_BASE_URL:-}` which becomes "" when the
  // host env var is unset, and z.string().url() would otherwise reject that.
  EHR_FHIR_BASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().url().optional(),
  ),

  // Daily.co REST API key — required for POST /api/telemed/room.
  // If unset, the endpoint returns 503 "not-configured".
  DAILY_API_KEY: z.string().optional(),
  TELEMED_JOIN_SECRET: z.string().min(32).optional(),

  // PR 1c — Google OAuth client id. When unset, /api/auth/sso/google and
  // /api/auth/signup/google return 503. The frontend reads its own
  // VITE_GOOGLE_OAUTH_CLIENT_ID separately at build time; both must be
  // set (to the SAME value) to enable the "Continue with Google" button.
  // Empty-string handling mirrors EHR_FHIR_BASE_URL.
  GOOGLE_OAUTH_CLIENT_ID: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(10).optional(),
  ),

  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  MAX_AUDIO_MB:  z.coerce.number().int().positive().default(200),

  // PR 3 — Outbound email.
  //  'log' → LogDevAdapter (prints to stdout). Default for dev/CI. REFUSED in production.
  //  'ses' → SesAdapter (real outbound via AWS SES). Required vars below.
  EMAIL_ADAPTER:        z.enum(['log', 'ses']).default('log'),
  EMAIL_FROM:           z.string().default('Fanoni Scribe <noreply@fanoni.ai>'),
  // Required when EMAIL_ADAPTER=ses:
  AWS_REGION:           z.string().default('us-east-2'),
  AWS_SES_CONFIG_SET:   z.string().optional(),   // optional but enables bounce/complaint SNS pipe
  // Optional — if unset, SDK uses the default AWS credential chain (Cloud Run env vars,
  // metadata service, ~/.aws/credentials). For Cloud Run we'll set these explicitly from
  // Secret Manager so the IAM user is unmistakable.
  AWS_ACCESS_KEY_ID:    z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  // SNS confirms a subscription by POSTing to our webhook with a SubscribeURL.
  // We confirm only requests signed by ARNs starting with this prefix to prevent
  // a malicious actor from co-opting our endpoint into their own SNS topic.
  AWS_SNS_TOPIC_ARN:    z.string().optional(),

  // Stripe billing (Phase 4). All optional: when STRIPE_SECRET_KEY is unset the
  // billing route reports `configured: false` and the V2 screen stays in pilot
  // mode (no checkout/portal). Set all four to go live.
  STRIPE_SECRET_KEY:      z.string().optional(),
  STRIPE_WEBHOOK_SECRET:  z.string().optional(),   // whsec_… — verifies webhook signatures
  STRIPE_PRICE_ID:        z.string().optional(),   // the per-seat price the checkout subscribes to
  // Where Stripe redirects back to after checkout / portal. Defaults to the
  // first FRONTEND_ORIGIN + /billing when unset.
  STRIPE_RETURN_URL:      z.string().optional(),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error('Environment validation failed:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const telemedJoinSecret = env.TELEMED_JOIN_SECRET ?? env.JWT_ACCESS_SECRET;

if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
  console.error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');
  process.exit(1);
}

// Production must use a real email adapter — the LogDev one prints
// reset/invite links to stdout, which is a credential leak in prod.
// Skip the check for the worker + one-shot scripts (migrate / seed) —
// none of them send email, and forcing those containers to carry SES
// env vars adds blast radius for no benefit. Email is only sent by
// the api service in response to user actions.
const isNonApiEntry = (process.argv[1] ?? '').match(/(migrate|seed|worker)\.[jt]s$/) !== null;
if (env.NODE_ENV === 'production' && env.EMAIL_ADAPTER === 'log' && !isNonApiEntry) {
  console.error(
    'EMAIL_ADAPTER=log is REFUSED in production. ' +
    'Set EMAIL_ADAPTER=ses + AWS_ACCESS_KEY_ID/SECRET + EMAIL_FROM.',
  );
  process.exit(1);
}

// If ses is chosen, the from address must be a real email (not the default placeholder).
if (env.EMAIL_ADAPTER === 'ses') {
  if (!env.AWS_REGION) {
    console.error('EMAIL_ADAPTER=ses requires AWS_REGION');
    process.exit(1);
  }
  // We don't validate AWS_ACCESS_KEY_ID/SECRET here because Cloud Run can
  // mount via the default credential chain (metadata or instance role).
  // The SDK will throw a clear error if neither path resolves.
}
