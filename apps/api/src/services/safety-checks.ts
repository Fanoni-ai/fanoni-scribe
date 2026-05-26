export type SafetyAlertSeverity = 'info' | 'warning' | 'critical';
export type SafetyAlertKind = 'red-flag' | 'allergy-conflict' | 'drug-interaction';

export interface SafetyAlert {
  kind: SafetyAlertKind;
  severity: SafetyAlertSeverity;
  code: string;
  title: string;
  message: string;
  evidence?: string;
}

interface DrugInteractionLike {
  id: string;
  severity: 'major' | 'moderate';
  drugA: string;
  drugB: string;
  mechanism: string;
  recommendation: string;
}

interface SoapLike {
  hpi?: unknown;
  assessment?: unknown;
  plan?: unknown;
  icd10?: unknown;
  medicationInteractions?: DrugInteractionLike[];
}

const ALLERGY_MED_CONFLICTS: Array<{ allergy: RegExp; med: RegExp; label: string }> = [
  { allergy: /\b(penicillin|amoxicillin|ampicillin|augmentin)\b/i, med: /\b(amoxicillin|ampicillin|augmentin|penicillin)\b/i, label: 'penicillin-class antibiotic' },
  { allergy: /\b(sulfa|sulfonamide|bactrim|tmp-smx)\b/i, med: /\b(bactrim|tmp-smx|trimethoprim[-\s/]?sulfamethoxazole|sulfamethoxazole)\b/i, label: 'sulfonamide antibiotic' },
  { allergy: /\b(aspirin|asa|nsaid|ibuprofen|naproxen)\b/i, med: /\b(aspirin|ibuprofen|naproxen|ketorolac|toradol)\b/i, label: 'NSAID' },
];

function asTextList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => typeof v === 'string' ? v : JSON.stringify(v));
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(asTextList);
  return [];
}

/** Text we use to evaluate clinical red flags. Excludes the Plan list
 *  because the Plan typically contains "return precautions for chest pain,
 *  focal weakness" — language about future hypothetical symptoms that
 *  triggered false-positive critical alerts. The Plan IS still inspected
 *  for the allergy-conflict check (where the medication actually appears). */
function diagnosticSoapText(soap: unknown): string {
  const s = (soap ?? {}) as SoapLike;
  return [
    ...asTextList(s.hpi),
    ...asTextList(s.assessment),
    ...asTextList(s.icd10),
  ].join('\n');
}

/** Negation markers that, when present anywhere in a sentence, mean the
 *  symptom mentioned in that sentence is documented as ABSENT. Covers
 *  both sentence-leading ("denies X") and mid-sentence ("ROS is negative
 *  for X", "reports no X") phrasings. */
const NEGATION_IN_SENTENCE = /\b(denies?|denied|no\s|without|negative for|no history of|no longer|absent|ruled? out|reports? no|status post)\b/i;

/** True iff `symptomRegex` matches in at least one sentence that contains
 *  NO negation marker. Catches the false-positive class where "A review of
 *  systems is negative for chest pain, shortness of breath" matches the
 *  raw text but the symptom is actually documented as ABSENT. */
function symptomActivelyPresent(text: string, symptomRegex: RegExp): boolean {
  const sentences = text.split(/[.;\n]+/);
  for (const raw of sentences) {
    const s = raw.trim();
    if (s.length === 0) continue;
    if (!symptomRegex.test(s)) continue;
    if (NEGATION_IN_SENTENCE.test(s)) continue;
    return true;
  }
  return false;
}

export function evaluateSafety(soap: unknown, patientAllergies: string[] = []): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  // For red-flag checks, look in HPI + Assessment + ICD-10 only (NOT Plan,
  // which routinely contains return-precaution language about hypothetical
  // future symptoms). Per-sentence negation check then filters mentions
  // documented as ABSENT (denies/no/negative for/etc).
  const text = diagnosticSoapText(soap);

  if (symptomActivelyPresent(text, /\b(suicidal ideation|suicide|self[-\s]?harm|R45\.851)\b/i)) {
    alerts.push({
      kind: 'red-flag',
      severity: 'critical',
      code: 'RED_FLAG_SI',
      title: 'Suicidal ideation documented',
      message: 'Review safety plan, crisis resources, and disposition before signing.',
      evidence: 'SOAP/codes mention suicidal ideation or R45.851.',
    });
  }
  if (symptomActivelyPresent(text, /\b(chest pain|pressure in (my )?chest)\b/i) &&
      symptomActivelyPresent(text, /\b(shortness of breath|dyspnea|sob\b|diaphoretic|radiating)\b/i)) {
    alerts.push({
      kind: 'red-flag',
      severity: 'critical',
      code: 'RED_FLAG_CHEST_PAIN_DYSPNEA',
      title: 'Chest pain with dyspnea symptoms',
      message: 'Confirm acute cardiopulmonary evaluation and disposition.',
    });
  }
  if (symptomActivelyPresent(text, /\b(focal weakness|facial droop|slurred speech|aphasia|one[-\s]?sided weakness|hemiparesis)\b/i)) {
    alerts.push({
      kind: 'red-flag',
      severity: 'critical',
      code: 'RED_FLAG_NEURO_DEFICIT',
      title: 'Possible focal neurologic deficit',
      message: 'Confirm stroke/TIA evaluation and disposition.',
    });
  }

  const planText = asTextList((soap as SoapLike | null)?.plan).join('\n');
  for (const allergy of patientAllergies) {
    for (const rule of ALLERGY_MED_CONFLICTS) {
      if (rule.allergy.test(allergy) && rule.med.test(planText)) {
        alerts.push({
          kind: 'allergy-conflict',
          severity: 'critical',
          code: 'ALLERGY_MED_CONFLICT',
          title: 'Medication conflicts with documented allergy',
          message: `Plan mentions a ${rule.label} despite allergy "${allergy}".`,
          evidence: planText,
        });
      }
    }
  }

  // Drug-drug interactions — pre-computed by the pipeline (services/
  // drug-interactions.ts runs over the Comprehend RxNorm active-meds list)
  // and persisted into soap.medicationInteractions. Surface each one as a
  // safety alert so the UI badge/banner stack uses one rendering path.
  const interactions = (soap as SoapLike | null)?.medicationInteractions ?? [];
  for (const i of interactions) {
    alerts.push({
      kind: 'drug-interaction',
      severity: i.severity === 'major' ? 'critical' : 'warning',
      code: `DDI_${i.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`,
      title: `${i.severity === 'major' ? 'Major' : 'Moderate'} interaction: ${i.drugA} + ${i.drugB}`,
      message: i.recommendation,
      evidence: i.mechanism,
    });
  }

  return alerts;
}

