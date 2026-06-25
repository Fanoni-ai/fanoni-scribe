/* Express app factory. */
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './env.js';
import { healthcheck } from './db.js';
import { errorHandler } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { patientsRouter } from './routes/patients.js';
import { visitsRouter } from './routes/visits.js';
import { visitParticipantsRouter } from './routes/visit-participants.js';
import { audioRouter } from './routes/audio.js';
import { teamRouter } from './routes/team.js';
import { tenantRouter } from './routes/tenant.js';
import { auditRouter } from './routes/audit.js';
import { clinicalRouter } from './routes/clinical.js';
import { consentsRouter } from './routes/consents.js';
import { telemedRouter } from './routes/telemed.js';
import { webhooksRouter } from './routes/webhooks.js';
import { adminSuppressionsRouter } from './routes/admin-suppressions.js';
import { adminQueueRouter } from './routes/admin-queue.js';
import { testHelpersRouter } from './routes/test-helpers.js';
import { templatesRouter } from './routes/templates.js';
import { notificationsRouter } from './routes/notifications.js';
import { formsRouter } from './routes/forms.js';
import { publicFormsRouter } from './routes/public-forms.js';
import { billingRouter, stripeWebhookHandler } from './routes/billing.js';
import { analyticsRouter } from './routes/analytics.js';
import { log } from './log.js';
import { getQueueStats } from './queue.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1); // behind nginx

  const allowedOrigins = new Set(env.FRONTEND_ORIGIN);
  // Wildcard suffixes — entries starting with "*." match any subdomain.
  // Supports e.g. "*.ehr.fanoni.ai" so all EHR tenant subdomains are allowed.
  const wildcardSuffixes = env.FRONTEND_ORIGIN
    .filter((o) => o.startsWith('*.'))
    .map((o) => o.slice(1)); // strip leading '*', keep '.ehr.fanoni.ai'

  app.use(cors({
    origin: (origin, cb) => {
      // No Origin header at all (same-origin requests, curl, health checks) is
      // fine — those carry no cross-origin risk.
      if (!origin) return cb(null, true);
      // #70 — Origin: 'null' (sandboxed iframes, srcdoc, file://, data:) must
      // NOT receive a credentialed CORS grant: reflecting `Access-Control-
      // Allow-Origin: null` with credentials enabled is a CSRF/exfil vector.
      // Return false (not an Error) so the request still completes without a
      // 500 — but with no allow-origin header, the browser blocks any
      // cross-origin credentialed read. (Was previously allowed; tightened.)
      if (origin === 'null') return cb(null, false);
      if (allowedOrigins.has(origin)) return cb(null, true);
      if (wildcardSuffixes.some((suffix) => origin.endsWith(suffix))) return cb(null, true);
      cb(new Error(`Origin ${origin} not allowed`));
    },
    credentials: true,
  }));
  app.use(cookieParser());
  // Stripe webhook MUST see the raw request bytes to verify its signature, so
  // it is mounted with express.raw BEFORE the global express.json() parser.
  app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), stripeWebhookHandler);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));

  // Tight rate limit on auth endpoints in PRODUCTION — login is the
  // highest-value attack surface. In non-production environments (dev,
  // test, CI) the limit is loosened to 200/min so Playwright workers
  // can hammer it during e2e runs without tripping the limiter.
  // Caught 2026-05-26: CI's mobile-safari + desktop-chrome workers
  // collectively issued >10 logins/min, all blocked with 429 — looked
  // like a WebKit navigation timeout but was a rate-limit response.
  app.use('/api/auth/login', rateLimit({
    windowMs: 60_000,
    max: env.NODE_ENV === 'production' ? 10 : 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate-limited', message: 'Too many attempts. Try again in a minute.' },
  }));

  // #76 — the other unauthenticated, abusable auth endpoints need their own
  // tight limiters, not just the 300/min global fallback. Account creation,
  // password-reset request/consume, and SSO are all credential-stuffing /
  // enumeration / spam surfaces. Generous in non-prod so Playwright doesn't 429.
  const sensitiveAuthLimiter = rateLimit({
    windowMs: 60_000,
    max: env.NODE_ENV === 'production' ? 10 : 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate-limited', message: 'Too many attempts. Try again in a minute.' },
  });
  for (const p of [
    '/api/auth/signup',
    '/api/auth/signup/google',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/sso/google',
    '/api/auth/sso/ehr',
    '/api/auth/accept-invite',
  ]) {
    app.use(p, sensitiveAuthLimiter);
  }

  // Looser overall limit. Non-production gets headroom for the Playwright
  // suite — as it grew (v2-live polls visit status via the API) a full run
  // crossed 300 req/min and later-scheduled tests 429'd, the same failure
  // mode as the 2026-05-26 login-limiter incident above.
  app.use('/api', rateLimit({
    windowMs: 60_000,
    max: env.NODE_ENV === 'production' ? 300 : 1500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate-limited', message: 'Rate limit exceeded.' },
  }));

  // Request log line per request (stdout only — no PHI in URLs).
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      log.info('http', {
        m: req.method, p: req.path, s: res.statusCode, ms: Date.now() - start,
      });
    });
    next();
  });

  // Health endpoints.
  app.get('/api/health/fhir-store', async (_req, res) => {
    try {
      const { ping } = await import('./services/fhir-store.js');
      const result = await ping();
      res.status(result.ok ? 200 : 503).json({
        backend: env.FHIR_BACKEND,
        project: env.GOOGLE_CLOUD_PROJECT,
        dataset: env.GCP_FHIR_DATASET,
        store:   env.GCP_FHIR_STORE,
        ...result,
      });
    } catch (err) {
      res.status(503).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get('/api/health', async (_req, res) => {
    const db = await healthcheck();
    const queue = await getQueueStats().catch((err) => ({
      enabled: env.REDIS_URL ? true : false,
      error: (err as Error).message,
    }));
    res.status(db ? 200 : 503).json({
      ok: db,
      db,
      queue,
      pipeline: {
        // Step 1+2 — Gemini Pro (transcribe + structured extract)
        gemini: {
          configured: !!env.GOOGLE_AI_API_KEY || env.GOOGLE_GENAI_VERTEX,
          mode:       env.GOOGLE_GENAI_VERTEX ? 'vertex-ai' : 'public-api',
          baaEligible: env.GOOGLE_GENAI_VERTEX,
          proModel:   env.GEMINI_PRO_MODEL,
          flashModel: env.GEMINI_FLASH_MODEL,
        },
        // Step 3 — ICD-10 + E/M reasoning
        icd10: {
          provider: env.ICD10_PROVIDER,
          configured: env.ICD10_PROVIDER === 'gemini'
            ? (!!env.GOOGLE_AI_API_KEY || env.GOOGLE_GENAI_VERTEX)
            : !!env.ANTHROPIC_API_KEY,
          model: env.ICD10_PROVIDER === 'gemini' ? env.GEMINI_FLASH_MODEL : env.ANTHROPIC_MODEL,
        },
        // AWS Comprehend Medical augment for step 3 ICD-10. Cross-checks
        // the LLM's codes against a purpose-built classifier.
        comprehendMedicalAugment: {
          active: env.ICD10_AUGMENT_AWS,
          configured: !!env.AWS_ACCESS_KEY_ID && !!env.AWS_SECRET_ACCESS_KEY,
          region: env.AWS_REGION,
          minScore: env.ICD10_AUGMENT_AWS_MIN_SCORE,
          note: env.ICD10_AUGMENT_AWS
            ? 'Runs InferICD10CM on every visit and merges high-confidence codes alongside the LLM codes.'
            : 'Inactive — set ICD10_AUGMENT_AWS=true to enable ICD-10 cross-check.',
        },
        // FHIR Store mirror — written alongside Postgres when enabled.
        fhirStore: {
          backend: env.FHIR_BACKEND,
          configured: !!env.GCP_FHIR_DATASET && !!env.GCP_FHIR_STORE && !!env.GOOGLE_CLOUD_PROJECT,
          project: env.GOOGLE_CLOUD_PROJECT,
          dataset: env.GCP_FHIR_DATASET,
          store: env.GCP_FHIR_STORE,
        },
      },
      // Legacy shape — kept so the existing Admin tab keeps rendering.
      llm: {
        provider: 'gemini',
        configured: !!env.GOOGLE_AI_API_KEY || env.GOOGLE_GENAI_VERTEX,
        proModel:   env.GEMINI_PRO_MODEL,
        flashModel: env.GEMINI_FLASH_MODEL,
      },
      version: process.env.APP_VERSION ?? 'dev',
    });
  });

  // Routes.
  app.use('/api/auth',     authRouter);
  app.use('/api/patients', patientsRouter);
  app.use('/api/visits',   visitsRouter);
  app.use('/api/visits',   visitParticipantsRouter); // /api/visits/:visitId/participants
  app.use('/api/visits',   audioRouter);    // /api/visits/:id/audio + /transcribe
  app.use('/api/team',     teamRouter);
  app.use('/api/tenant',   tenantRouter);
  app.use('/api/audit',    auditRouter);
  // External webhooks (SNS bounce/complaint for SES, etc). Public, signature-verified.
  // MOUNTED BEFORE the catch-all '/api' routers below — clinicalRouter applies
  // requireAuth to anything entering it, which would 401 webhook requests.
  app.use('/api/webhooks', webhooksRouter);
  // #155 — patient-facing form submission. PUBLIC by design: a tokenized
  // URL is the only credential, validated by the route itself. Mounted
  // BEFORE the authed /api/forms router so requireAuth never sees it.
  app.use('/api/p', publicFormsRouter);
  // Admin endpoints — Owner-only. Mount before catch-all '/api'.
  app.use('/api/admin/suppressions', adminSuppressionsRouter);
  app.use('/api/admin/queue', adminQueueRouter);
  // Note templates — community + per-tenant. Mount before catch-all '/api'.
  app.use('/api/templates', templatesRouter);
  // Phase 4 surfaces — mount before catch-all '/api'. (billing/webhook is
  // already handled above with a raw body parser; this router serves the
  // authenticated GET/checkout/portal endpoints.)
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/forms',         formsRouter);
  app.use('/api/billing',       billingRouter);
  app.use('/api/analytics',     analyticsRouter);
  // Test-only helpers — only mounted in dev/test. The boot guard in env.ts
  // already refuses production with EMAIL_ADAPTER=log; this is the same
  // pattern for test scaffolding. If /api/_test/* responds in production,
  // something is very wrong.
  if (env.NODE_ENV !== 'production') {
    app.use('/api/_test', testHelpersRouter);
    log.info('test-helpers mounted at /api/_test (NODE_ENV != production)');
  }
  // Telehealth — Daily.co room creation
  app.use('/api/telemed',  telemedRouter);
  // Clinical resource endpoints — /api/patients/:id/* and /api/visits/:id/clinical
  app.use('/api',          clinicalRouter);
  // Tier 3.13 — /api/visits/:id/consents + /api/patients/:id/consents
  app.use('/api',          consentsRouter);

  app.use(errorHandler);
  return app;
}
