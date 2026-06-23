/* Pure assertion module (issue #57 §4a, TC-3).
 *
 * Extracted from run.mjs so it can be unit-tested without standing up the
 * stack or burning Gemini tokens. evaluate(scenario, visit) → { results, passed }
 * where each result is { name, pass, detail? }. The runner just calls this
 * and prints; it owns no assertion semantics itself.
 *
 * `scenario.criteria` shape (all optional):
 *   requiredIcd:      string[]   prefix-match against soap.icd10[].code
 *   forbiddenTerms:   string[]   case-insensitive substring over flattened SOAP
 *   medList:          string[]   case-insensitive substring over flattened SOAP
 *   hpiMustInclude:   string[]   case-insensitive substring over soap.hpi
 *   expectedAlerts:   string[]   match against visit.safetyAlerts[].kind;
 *                                empty array asserts NO critical alert
 *   expectGuardrails: string[]   soap.guardrails.findings[].kind must include
 *   forbidGuardrails: string[]   soap.guardrails.findings[].kind must NOT include
 *   expectBlocked:    boolean    matches !!soap.guardrails.blocked
 */

export function evaluate(scenario, visit) {
  const soap = visit?.soap ?? {};
  const flat = JSON.stringify(soap).toLowerCase();
  const icdCodes = (soap.icd10 ?? []).map((c) => c.code);
  const c = scenario.criteria ?? {};
  const results = [];
  const push = (name, pass, detail) => results.push(detail ? { name, pass, detail } : { name, pass });

  for (const code of c.requiredIcd ?? []) {
    push(`requiredIcd ${code}`, icdCodes.some((x) => x.startsWith(code)), `got [${icdCodes.join(', ')}]`);
  }
  for (const term of c.forbiddenTerms ?? []) {
    push(`forbiddenTerm !${term}`, !flat.includes(term.toLowerCase()));
  }
  const alerts = visit?.safetyAlerts ?? [];
  const alertKinds = alerts.map((a) => a.kind);
  if ((c.expectedAlerts ?? []).length === 0) {
    push('no critical safety alerts', !alerts.some((a) => a.severity === 'critical'), `alerts: [${alertKinds.join(', ')}]`);
  } else {
    for (const kind of c.expectedAlerts) push(`expectedAlert ${kind}`, alertKinds.includes(kind));
  }
  for (const med of c.medList ?? []) {
    push(`med ${med}`, flat.includes(med.toLowerCase()));
  }
  for (const s of c.hpiMustInclude ?? []) {
    push(`hpi includes "${s}"`, (soap.hpi ?? '').toLowerCase().includes(s.toLowerCase()));
  }

  // #66/#77 Layer B — hallucination-guardrail assertions over the REAL pipeline.
  const guardrails = soap.guardrails ?? { findings: [], blocked: false };
  const gKinds = (guardrails.findings ?? []).map((f) => f.kind);
  for (const kind of c.expectGuardrails ?? []) {
    push(`guardrail fired: ${kind}`, gKinds.includes(kind), `kinds: [${gKinds.join(', ') || 'none'}]`);
  }
  for (const kind of c.forbidGuardrails ?? []) {
    push(`no guardrail: ${kind}`, !gKinds.includes(kind), `kinds: [${gKinds.join(', ') || 'none'}]`);
  }
  if (c.expectBlocked != null) {
    push(`guardrail blocked=${c.expectBlocked}`, !!guardrails.blocked === c.expectBlocked, `blocked=${!!guardrails.blocked}`);
  }

  const passed = results.every((r) => r.pass);
  return { results, passed };
}

export function provenanceTally(visit) {
  const bySource = {};
  for (const code of visit?.soap?.icd10 ?? []) {
    bySource[code.source ?? 'llm'] = (bySource[code.source ?? 'llm'] ?? 0) + 1;
  }
  return bySource;
}
