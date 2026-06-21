/* Hallucination guardrails (issue #66).
 *
 * The system has rich correctness *plumbing* (transcript-anchored citations,
 * Comprehend cross-checks) but, before this, almost none of it VERIFIED output
 * against the transcript ground truth:
 *   - citations were a LABEL the LLM claimed, never a CHECK against transcript[idx]
 *   - the "unverified" pill only fired on EMPTY sources; a fabricated claim with
 *     a wrong-but-non-empty index rendered as a normal anchored chip
 *   - family-history-as-PMH was logged but still persisted
 *   - omitted findings (the #1 clinical blind spot) were never detected
 *   - med doses were never validated against what was actually said
 *
 * This module adds DETERMINISTIC detectors (defense in depth: detect → gate):
 *   1. verifyCitations    — every cited claim must be supported by the span it cites
 *   2. checkDoseFidelity  — every SOAP dose must appear in the transcript
 *   3. detectOmissions    — red-flags SAID in the transcript must be CHARTED
 *   4. pmhConflictFindings — family-hx/negated/hypothetical PMH → flag (+ caller drops)
 *
 * Deterministic on purpose: it runs at sign-time with zero model tokens, is the
 * authoritative gate even for visits processed before this code shipped, and is
 * unit-testable against real transcripts (no mocks). An LLM semantic-grounding
 * pass can layer on top later; the lexical pass already catches the wrong-index
 * and absent-dose classes that are invisible today.
 *
 * Blocking policy is deliberately NARROW so notes stay signable: we hard-block
 * only on (a) hallucinated family-history-as-PMH and (b) unsupported CRITICAL
 * claims. Everything else surfaces as a review warning the provider must see.
 */

export type GuardrailSeverity = 'info' | 'warning' | 'critical';

export type GuardrailKind =
  | 'unsupported-citation' // cited span does not support the claim (wrong index)
  | 'invalid-citation' // citation index out of transcript range
  | 'unverified-claim' // clinical claim carries no citation at all
  | 'dose-fidelity' // SOAP dose/number not found in the transcript
  | 'omission' // red-flag said in transcript but absent from the note
  | 'pmh-family-history' // "PMH" item is actually family history (hallucination)
  | 'pmh-negated' // "PMH" item the patient/doctor explicitly denied
  | 'pmh-hypothetical'; // "PMH" item discussed as rule-out, not confirmed

export interface GuardrailFinding {
  kind: GuardrailKind;
  severity: GuardrailSeverity;
  code: string;
  title: string;
  message: string;
  /** Which SOAP field the finding is about, e.g. 'plan[1]', 'hpi', 'pmh'. */
  field?: string;
  /** True iff this finding must block signing until resolved/acknowledged. */
  blocking: boolean;
}

export interface GuardrailResult {
  findings: GuardrailFinding[];
  /** True iff any finding blocks signing. */
  blocked: boolean;
  /** Lightweight metrics for the eval harness + monitoring. */
  metrics: {
    claimsChecked: number;
    claimsUnsupported: number;
    dosesChecked: number;
    dosesUnverified: number;
    redFlagsInTranscript: number;
    redFlagsOmitted: number;
  };
}

/* ── shapes (kept local + structural, like safety-checks.ts) ─────────────── */

interface TranscriptLike {
  text?: unknown;
}

interface CitationItem {
  name?: unknown;
  dose?: unknown;
  sources?: unknown;
}

interface SoapLike {
  hpi?: unknown;
  hpiSources?: unknown;
  assessment?: unknown;
  assessmentSources?: unknown;
  plan?: unknown;
  planSources?: unknown;
  citations?: { medications?: CitationItem[] } | unknown;
}

/* ── small text utilities ────────────────────────────────────────────────── */

const STOPWORDS = new Set([
  'this', 'that', 'with', 'from', 'have', 'has', 'had', 'will', 'would', 'should',
  'patient', 'reports', 'denies', 'states', 'note', 'noted', 'also', 'were', 'was',
  'and', 'the', 'for', 'are', 'his', 'her', 'their', 'they', 'them', 'who', 'which',
  'history', 'present', 'illness', 'plan', 'assessment', 'continue', 'consider',
  'recommend', 'follow', 'return', 'precautions', 'today', 'visit', 'year', 'old',
]);

/** Significant tokens: alpha words >= 4 chars (minus stopwords) PLUS any
 *  digit-bearing token (doses, codes, "81mg", "f33.2"). Lowercased. */
function significantTokens(s: string): Set<string> {
  const out = new Set<string>();
  const raw = s.toLowerCase().match(/[a-z][a-z-]{2,}|\d[\d.]*[a-z]*/g) ?? [];
  for (const t of raw) {
    if (/\d/.test(t)) { out.add(t); continue; }
    if (t.length >= 4 && !STOPWORDS.has(t)) out.add(t);
  }
  return out;
}

function toText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(toText).join('\n');
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).map(toText).join('\n');
  return String(value);
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'string' ? v : toText(v)));
  if (typeof value === 'string') return [value];
  return [];
}

function transcriptTexts(transcript: TranscriptLike[]): string[] {
  return transcript.map((u) => (typeof u?.text === 'string' ? u.text : ''));
}

/* CRITICAL clinical patterns — an unsupported claim or omission touching one of
 * these escalates to blocking/critical. Mirrors the red-flags in
 * safety-checks.ts so the two layers agree on what "critical" means. */
const CRITICAL_PATTERNS: RegExp[] = [
  /\bsuicid|self[-\s]?harm|r45\.851\b/i,
  /\bchest pain|chest pressure\b/i,
  /\b(shortness of breath|dyspnea|diaphore|radiat)/i,
  /\b(focal weakness|facial droop|slurred speech|aphasia|hemiparesis|stroke|tia)\b/i,
  /\banaphylax|angioedema\b/i,
  /\boverdose|toxic|sepsis|hemorrhage|gi bleed\b/i,
];

function isCritical(text: string): boolean {
  return CRITICAL_PATTERNS.some((re) => re.test(text));
}

/* Negation inside a sentence → the symptom is documented ABSENT.
 * Shared semantics with safety-checks.ts symptomActivelyPresent(). */
const NEGATION_IN_SENTENCE =
  /\b(denies?|denied|no\s|without|negative for|no history of|no longer|absent|ruled? out|reports? no|never)\b/i;

function activelyPresent(text: string, re: RegExp): boolean {
  for (const raw of text.split(/[.;\n]+/)) {
    const s = raw.trim();
    if (!s || !re.test(s)) continue;
    if (NEGATION_IN_SENTENCE.test(s)) continue;
    return true;
  }
  return false;
}

/* ── 1. Citation / span grounding ────────────────────────────────────────── */

/** A single cited claim: the claim text + the transcript indices it cites. */
interface Claim {
  field: string;
  text: string;
  sources: number[];
}

function collectClaims(soap: SoapLike): Claim[] {
  const claims: Claim[] = [];
  const hpi = toText(soap.hpi);
  if (hpi.trim()) {
    claims.push({ field: 'hpi', text: hpi, sources: numArray(soap.hpiSources) });
  }
  const assessment = asStringArray(soap.assessment);
  const aSrc = nestedNumArray(soap.assessmentSources);
  assessment.forEach((t, i) => claims.push({ field: `assessment[${i}]`, text: t, sources: aSrc[i] ?? [] }));
  const plan = asStringArray(soap.plan);
  const pSrc = nestedNumArray(soap.planSources);
  plan.forEach((t, i) => claims.push({ field: `plan[${i}]`, text: t, sources: pSrc[i] ?? [] }));
  return claims;
}

function numArray(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [];
}
function nestedNumArray(v: unknown): number[][] {
  return Array.isArray(v) ? v.map(numArray) : [];
}

/* Conservative clinical-term ↔ lay-term synonyms so a correct citation isn't
 * flagged as "unsupported" just because the clinician used the everyday word
 * (BUG-032: "Hyperlipidemia" citing "managing your cholesterol"). Kept narrow —
 * each entry is a well-established equivalence, not a loose association. */
const CLINICAL_SYNONYMS: Record<string, string[]> = {
  hyperlipidemia: ['cholesterol', 'lipid', 'lipids', 'dyslipidemia'],
  dyslipidemia: ['cholesterol', 'lipid', 'lipids', 'hyperlipidemia'],
  hypertension: ['blood', 'pressure'],
  hypertensive: ['blood', 'pressure'],
  diabetes: ['sugar', 'sugars', 'glucose', 'glycemic'],
  diabetic: ['sugar', 'sugars', 'glucose', 'glycemic'],
  hyperglycemia: ['sugar', 'sugars', 'glucose'],
  neuropathy: ['numbness', 'tingling'],
  neuropathic: ['numbness', 'tingling'],
};

/** Does the cited span lexically support the claim? Supported iff at least one
 *  significant token of the claim — or a well-established clinical synonym of
 *  it — appears in the referenced utterances. */
function spanSupports(claimText: string, refText: string): boolean {
  const claimTokens = significantTokens(claimText);
  if (claimTokens.size === 0) return true; // nothing substantive to verify
  const refTokens = significantTokens(refText);
  for (const t of claimTokens) {
    if (refTokens.has(t)) return true;
    const syns = CLINICAL_SYNONYMS[t];
    if (syns && syns.some((s) => refTokens.has(s))) return true;
  }
  return false;
}

export function verifyCitations(soap: SoapLike, transcript: TranscriptLike[]): GuardrailFinding[] {
  const findings: GuardrailFinding[] = [];
  const texts = transcriptTexts(transcript);
  const n = texts.length;

  for (const claim of collectClaims(soap)) {
    const critical = isCritical(claim.text);

    if (claim.sources.length === 0) {
      findings.push({
        kind: 'unverified-claim',
        severity: critical ? 'critical' : 'warning',
        code: 'UNVERIFIED_CLAIM',
        title: 'Claim has no transcript citation',
        message: `"${truncate(claim.text)}" is not anchored to any transcript utterance.`,
        field: claim.field,
        blocking: critical,
      });
      continue;
    }

    const outOfRange = claim.sources.filter((i) => i < 0 || i >= n);
    if (outOfRange.length > 0) {
      findings.push({
        kind: 'invalid-citation',
        severity: critical ? 'critical' : 'warning',
        code: 'INVALID_CITATION',
        title: 'Citation points outside the transcript',
        message: `"${truncate(claim.text)}" cites utterance index ${outOfRange.join(', ')} but the transcript has ${n}.`,
        field: claim.field,
        blocking: critical,
      });
      continue;
    }

    const refText = claim.sources.map((i) => texts[i]).join('\n');
    if (!spanSupports(claim.text, refText)) {
      findings.push({
        kind: 'unsupported-citation',
        severity: critical ? 'critical' : 'warning',
        code: 'UNSUPPORTED_CITATION',
        title: 'Cited span does not support the claim',
        message: `"${truncate(claim.text)}" cites utterances that share no clinical content with the claim — possible fabrication.`,
        field: claim.field,
        blocking: critical,
      });
    }
  }
  return findings;
}

/* ── 2. Dose / numeric fidelity ──────────────────────────────────────────── */

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000,
};

/** Normalize spoken numbers in transcript text to digits so "five hundred" and
 *  "one thousand" match SOAP doses written as "500" / "1000". Handles the
 *  common "<tens> <unit>" and "<n> hundred/thousand" dictation patterns. */
function normalizeSpokenNumbers(text: string): string {
  // Strip digit-grouping commas first: ASR/dictation often writes "1,000 mg"
  // for a SOAP dose stored as "1000 mg" (BUG-032 false positive).
  let out = text.toLowerCase().replace(/(?<=\d),(?=\d{3}\b)/g, '');
  // "<a> hundred|thousand [<b>]"  e.g. "five hundred", "one thousand", "five hundred twenty"
  out = out.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+(hundred|thousand)(?:\s+(?:and\s+)?(\w+))?\b/g,
    (m, a: string, scale: string, tail?: string) => {
      let val = NUMBER_WORDS[a] * NUMBER_WORDS[scale];
      if (tail && NUMBER_WORDS[tail] != null && NUMBER_WORDS[tail] < 100) val += NUMBER_WORDS[tail];
      return ` ${val} `;
    },
  );
  // standalone tens/units, e.g. "fifty milligrams"
  out = out.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b/g,
    (m, w: string) => ` ${NUMBER_WORDS[w]} `);
  return out;
}

/** Dose-bearing tokens in a SOAP string: "500 mg", "81mg", "10 units", "0.5 ml". */
function extractDoses(s: string): string[] {
  const out: string[] = [];
  const re = /(\d[\d.]*)\s?(mg|mcg|g|ml|units?|iu|mg\/kg|mcg\/kg|tablets?|puffs?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) out.push(`${m[1]} ${m[2].toLowerCase()}`);
  return out;
}

export function checkDoseFidelity(soap: SoapLike, transcript: TranscriptLike[]): GuardrailFinding[] {
  const findings: GuardrailFinding[] = [];
  const haystack = normalizeSpokenNumbers(transcriptTexts(transcript).join('\n'));

  // Doses appear in the Plan and in medication citations.
  const sources: Array<{ field: string; text: string }> = [];
  asStringArray(soap.plan).forEach((t, i) => sources.push({ field: `plan[${i}]`, text: t }));
  const meds = (soap.citations as { medications?: CitationItem[] } | undefined)?.medications;
  if (Array.isArray(meds)) {
    meds.forEach((md, i) => {
      const t = `${toText(md.name)} ${toText(md.dose)}`.trim();
      if (t) sources.push({ field: `medications[${i}]`, text: t });
    });
  }

  const seen = new Set<string>();
  for (const src of sources) {
    for (const dose of extractDoses(src.text)) {
      if (seen.has(dose + src.field)) continue;
      seen.add(dose + src.field);
      const [num, unit] = dose.split(' ');
      // Match the number adjacent to the same (or compatible) unit, OR the bare
      // number near any dose unit. Conservative: a miss is a review flag, not a block.
      const numEsc = num.replace(/\./g, '\\.');
      const present = new RegExp(`\\b${numEsc}\\s?(?:${unit}|mg|mcg|g|ml|units?|iu|tablets?|puffs?)?`, 'i').test(haystack);
      if (!present) {
        findings.push({
          kind: 'dose-fidelity',
          severity: 'warning',
          code: 'DOSE_NOT_IN_TRANSCRIPT',
          title: 'Dose not found in the transcript',
          message: `The note documents "${dose}" (${src.field}) but no matching dose was said. Verify against the recording.`,
          field: src.field,
          blocking: false,
        });
      }
    }
  }
  return findings;
}

/* ── 3. Omission / red-flag recall ───────────────────────────────────────── */

/* Red-flag phrases that, if SAID by anyone in the transcript and NOT reflected
 * in the note, are dangerous to drop. Each has a SOAP-side matcher to decide
 * "was it charted?" — usually the same phrase family. */
const RED_FLAG_PROBES: Array<{ code: string; label: string; transcript: RegExp; charted: RegExp }> = [
  { code: 'OMIT_CHEST_PAIN', label: 'chest pain', transcript: /\bchest pain|chest pressure|pressure in (my )?chest\b/i, charted: /\bchest pain|chest pressure\b/i },
  { code: 'OMIT_RADIATION', label: 'radiating pain', transcript: /\bradiat\w*\b/i, charted: /\bradiat\w*\b/i },
  { code: 'OMIT_DIAPHORESIS', label: 'diaphoresis', transcript: /\bdiaphore\w*|sweat\w*\b/i, charted: /\bdiaphore\w*|sweat\w*\b/i },
  { code: 'OMIT_DYSPNEA', label: 'shortness of breath', transcript: /\bshortness of breath|short of breath|dyspnea|can'?t breathe\b/i, charted: /\bshortness of breath|dyspnea|sob\b/i },
  { code: 'OMIT_SUICIDAL', label: 'suicidal ideation', transcript: /\bsuicid\w*|kill myself|end my life|self[-\s]?harm\b/i, charted: /\bsuicid\w*|self[-\s]?harm|r45\.851\b/i },
  { code: 'OMIT_NEURO', label: 'focal neuro deficit', transcript: /\bfacial droop|slurred speech|one[-\s]?sided weakness|can'?t move my (arm|leg)|numbness on one side\b/i, charted: /\bfocal weakness|facial droop|slurred speech|aphasia|hemiparesis\b/i },
  { code: 'OMIT_SYNCOPE', label: 'syncope', transcript: /\bpassed out|fainted|syncop\w*|lost consciousness\b/i, charted: /\bsyncop\w*|loss of consciousness|passed out\b/i },
];

export function detectOmissions(soap: SoapLike, transcript: TranscriptLike[]): GuardrailFinding[] {
  const findings: GuardrailFinding[] = [];
  const transcriptText = transcriptTexts(transcript).join('\n');
  // The note text we check for "was it charted" — narrative + lists, NOT plan
  // return-precautions (which mention hypothetical future red-flags).
  const noteText = [toText(soap.hpi), asStringArray(soap.assessment).join('\n')].join('\n');

  for (const probe of RED_FLAG_PROBES) {
    // Said (actively, not negated) in the transcript?
    if (!activelyPresent(transcriptText, probe.transcript)) continue;
    // Charted anywhere in the note?
    if (probe.charted.test(noteText)) continue;
    findings.push({
      kind: 'omission',
      severity: 'warning',
      code: probe.code,
      title: `Possible omission: ${probe.label}`,
      message: `"${probe.label}" appears to be stated in the recording but is not documented in the note. Review before signing.`,
      field: 'hpi',
      blocking: false,
    });
  }
  return findings;
}

/* ── 4. PMH-conflict findings (family-hx / negated / hypothetical) ────────── */

export interface PmhConflictLike {
  llmDisplay: string;
  reason: 'pertains-to-family' | 'negated' | 'hypothetical';
}

export function pmhConflictFindings(conflicts: PmhConflictLike[]): GuardrailFinding[] {
  return conflicts.map((c) => {
    if (c.reason === 'pertains-to-family') {
      return {
        kind: 'pmh-family-history' as const,
        severity: 'critical' as const,
        code: 'PMH_IS_FAMILY_HISTORY',
        title: 'Past medical history is actually family history',
        message: `"${c.llmDisplay}" was charted as the patient's PMH but the recording attributes it to a family member. Dropped from PMH — confirm.`,
        field: 'pmh',
        blocking: true,
      };
    }
    if (c.reason === 'negated') {
      return {
        kind: 'pmh-negated' as const,
        severity: 'warning' as const,
        code: 'PMH_NEGATED',
        title: 'Past medical history item was denied',
        message: `"${c.llmDisplay}" was charted as PMH but the recording documents it as denied/absent. Review.`,
        field: 'pmh',
        blocking: false,
      };
    }
    return {
      kind: 'pmh-hypothetical' as const,
      severity: 'warning' as const,
      code: 'PMH_HYPOTHETICAL',
      title: 'Past medical history item is hypothetical',
      message: `"${c.llmDisplay}" was charted as PMH but the recording discusses it as a rule-out, not a confirmed condition. Review.`,
      field: 'pmh',
      blocking: false,
    };
  });
}

/* ── aggregate ───────────────────────────────────────────────────────────── */

export interface EvaluateGuardrailsInput {
  soap: unknown;
  transcript?: unknown;
  /** PMH conflicts already computed by the Comprehend SNOMED cross-check. */
  pmhConflicts?: PmhConflictLike[];
}

export function evaluateGuardrails(input: EvaluateGuardrailsInput): GuardrailResult {
  const soap = (input.soap ?? {}) as SoapLike;
  const transcript = (Array.isArray(input.transcript) ? input.transcript : []) as TranscriptLike[];

  const citationFindings = verifyCitations(soap, transcript);
  const doseFindings = checkDoseFidelity(soap, transcript);
  const omissionFindings = detectOmissions(soap, transcript);
  const pmhFindings = pmhConflictFindings(input.pmhConflicts ?? []);

  const findings = [...pmhFindings, ...citationFindings, ...doseFindings, ...omissionFindings];

  const claims = collectClaims(soap);
  const metrics = {
    claimsChecked: claims.length,
    claimsUnsupported: citationFindings.filter((f) => f.kind !== 'unverified-claim').length,
    dosesChecked: new Set(
      [...asStringArray(soap.plan)].flatMap(extractDoses),
    ).size,
    dosesUnverified: doseFindings.length,
    redFlagsInTranscript: RED_FLAG_PROBES.filter((p) =>
      activelyPresent(transcriptTexts(transcript).join('\n'), p.transcript),
    ).length,
    redFlagsOmitted: omissionFindings.length,
  };

  return { findings, blocked: findings.some((f) => f.blocking), metrics };
}

function truncate(s: string, max = 80): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
