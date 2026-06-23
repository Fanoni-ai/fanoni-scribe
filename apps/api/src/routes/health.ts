import { Router } from 'express';
import { env } from '../env.js';
import { healthcheck } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getQueueStats } from '../queue.js';

export const healthRouter = Router();

/** Public load-balancer contract. Keep this allow-list intentionally small. */
export function publicHealthBody(db: boolean) {
  return {
    ok: db,
    db,
    version: process.env.APP_VERSION ?? 'unknown',
  };
}

export function operationalHealthBody(db: boolean, queue: unknown) {
  return {
    ...publicHealthBody(db),
    queue,
    pipeline: {
      gemini: {
        configured: !!env.GOOGLE_AI_API_KEY || env.GOOGLE_GENAI_VERTEX,
        mode: env.GOOGLE_GENAI_VERTEX ? 'vertex-ai' : 'public-api',
        baaEligible: env.GOOGLE_GENAI_VERTEX,
        proModel: env.GEMINI_PRO_MODEL,
        flashModel: env.GEMINI_FLASH_MODEL,
      },
      icd10: {
        provider: env.ICD10_PROVIDER,
        configured: env.ICD10_PROVIDER === 'gemini'
          ? (!!env.GOOGLE_AI_API_KEY || env.GOOGLE_GENAI_VERTEX)
          : !!env.ANTHROPIC_API_KEY,
        model: env.ICD10_PROVIDER === 'gemini' ? env.GEMINI_FLASH_MODEL : env.ANTHROPIC_MODEL,
      },
      comprehendMedicalAugment: {
        active: env.ICD10_AUGMENT_AWS,
        configured: !!env.AWS_ACCESS_KEY_ID && !!env.AWS_SECRET_ACCESS_KEY,
        region: env.AWS_REGION,
        minScore: env.ICD10_AUGMENT_AWS_MIN_SCORE,
      },
      fhirStore: {
        backend: env.FHIR_BACKEND,
        configured: !!env.GCP_FHIR_DATASET && !!env.GCP_FHIR_STORE && !!env.GOOGLE_CLOUD_PROJECT,
        project: env.GOOGLE_CLOUD_PROJECT,
        dataset: env.GCP_FHIR_DATASET,
        store: env.GCP_FHIR_STORE,
      },
    },
  };
}

healthRouter.get('/', async (_req, res) => {
  const db = await healthcheck();
  res.status(db ? 200 : 503).json(publicHealthBody(db));
});

healthRouter.get('/details', requireAuth, requireRole('Owner', 'Admin'), async (_req, res) => {
  const db = await healthcheck();
  const queue = await getQueueStats().catch(() => ({
    enabled: Boolean(env.REDIS_URL),
    status: 'unavailable',
  }));
  res.status(db ? 200 : 503).json(operationalHealthBody(db, queue));
});

healthRouter.get('/fhir-store', requireAuth, requireRole('Owner', 'Admin'), async (_req, res) => {
  try {
    const { ping } = await import('../services/fhir-store.js');
    const result = await ping();
    res.status(result.ok ? 200 : 503).json({
      ok: result.ok,
      backend: env.FHIR_BACKEND,
      project: env.GOOGLE_CLOUD_PROJECT,
      dataset: env.GCP_FHIR_DATASET,
      store: env.GCP_FHIR_STORE,
      capability: result.capability,
    });
  } catch {
    res.status(503).json({ ok: false, error: 'fhir-store-unavailable' });
  }
});
