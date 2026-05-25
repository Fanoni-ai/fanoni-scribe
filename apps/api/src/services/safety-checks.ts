export type SafetyAlertSeverity = 'info' | 'warning' | 'critical';
export type SafetyAlertKind = 'red-flag' | 'allergy-conflict';

export interface SafetyAlert {
  kind: SafetyAlertKind;
  severity: SafetyAlertSeverity;
  code: string;
  title: string;
  message: string;
  evidence?: string;
}

interface SoapLike {
  hpi?: unknown;
  assessment?: unknown;
  plan?: unknown;
  icd10?: unknown;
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

function soapText(soap: unknown): string {
  const s = (soap ?? {}) as SoapLike;
  return [
    ...asTextList(s.hpi),
    ...asTextList(s.assessment),
    ...asTextList(s.plan),
    ...asTextList(s.icd10),
  ].join('\n');
}

export function evaluateSafety(soap: unknown, patientAllergies: string[] = []): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  const text = soapText(soap);

  if (/\b(suicidal ideation|suicide|self[-\s]?harm|R45\.851)\b/i.test(text)) {
    alerts.push({
      kind: 'red-flag',
      severity: 'critical',
      code: 'RED_FLAG_SI',
      title: 'Suicidal ideation documented',
      message: 'Review safety plan, crisis resources, and disposition before signing.',
      evidence: 'SOAP/codes mention suicidal ideation or R45.851.',
    });
  }
  if (/\b(chest pain|pressure in (my )?chest)\b/i.test(text) && /\b(shortness of breath|dyspnea|sob\b|diaphoretic|radiating)\b/i.test(text)) {
    alerts.push({
      kind: 'red-flag',
      severity: 'critical',
      code: 'RED_FLAG_CHEST_PAIN_DYSPNEA',
      title: 'Chest pain with dyspnea symptoms',
      message: 'Confirm acute cardiopulmonary evaluation and disposition.',
    });
  }
  if (/\b(focal weakness|facial droop|slurred speech|aphasia|one[-\s]?sided weakness|hemiparesis)\b/i.test(text)) {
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

  return alerts;
}

