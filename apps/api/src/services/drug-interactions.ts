/* Drug-drug interaction lookup — closes PRODUCTION_PLAN Tier 3.4.
 *
 * Upstream we already extract every medication via Comprehend Medical
 * InferRxNorm (RxCUI + entity text + NEGATION/PAST_HISTORY traits). This
 * module takes the ACTIVE meds (not negated, not past-hx) and checks each
 * pair against a curated table of clinically major drug-drug interactions.
 *
 * Why a curated table, not RxNav DDI: NIH retired the RxNav Interaction
 * API in January 2024 (sunset notice + Drugs.com partnership ended).
 * DrugBank requires a paid commercial license. The pragmatic
 * production-safe path is a small curated set of MAJOR-severity pairs that
 * cover the vast majority of clinically actionable interactions, each
 * grounded in FDA labeling so the alert language is defensible. Engineers
 * can extend the table over time.
 *
 * Matching uses RxNorm INGREDIENT names (drug regex) rather than RxCUI
 * codes directly, because Comprehend's top RxCUI may be at any term-type
 * (brand, semantic-clinical-drug-form, ingredient, etc.) and a strict
 * RxCUI equality check would miss the same ingredient in a different form.
 * The lookup is O(meds^2 * rules) — fine for the typical 3-8 active meds
 * per visit.
 */

export type InteractionSeverity = 'major' | 'moderate';

export interface DrugInteractionAlert {
  /** Stable id (e.g. 'warfarin+nsaid') so the same pair on a re-run yields
   *  the same id — used for de-duplication. */
  id: string;
  severity: InteractionSeverity;
  /** Generic-name display for med A (the one whose text appeared first). */
  drugA: string;
  /** Generic-name display for med B. */
  drugB: string;
  /** One-sentence mechanism summary suitable for a clinician chip. */
  mechanism: string;
  /** Action recommendation. */
  recommendation: string;
}

/** Input shape — exactly what `inferRxNorm` already returns, filtered to
 *  current meds (not negated, not past-hx). We accept a loose shape so
 *  unit tests can construct stand-ins without importing the full
 *  Comprehend types. */
export interface ActiveMed {
  /** The text as it appeared in the note ("warfarin 5 mg", "Coumadin"). */
  text: string;
  /** Optional RxCUI; not required for lookup. */
  rxcui?: string;
}

interface IngredientRule {
  /** Internal key used to construct deterministic alert ids. */
  key: string;
  /** Display name shown to clinicians (lowercase generic name). */
  display: string;
  /** Regex matched against the entity text. Use word boundaries; include
   *  common brand names and the generic root. CASE-INSENSITIVE. */
  match: RegExp;
}

interface InteractionRule {
  a: string;             // IngredientRule.key
  b: string;             // IngredientRule.key
  severity: InteractionSeverity;
  mechanism: string;
  recommendation: string;
}

/* ── Ingredient catalogue ──────────────────────────────────────────────
 * Each entry is one clinical "ingredient" (generic + brands). Brand
 * matches are intentionally narrow to avoid false positives — e.g. the
 * SSRI rule does NOT match "sertraline-like" prose, only the drug names.
 */
const INGREDIENTS: IngredientRule[] = [
  // Anticoagulants
  { key: 'warfarin',      display: 'warfarin',      match: /\b(warfarin|coumadin|jantoven)\b/i },
  { key: 'apixaban',      display: 'apixaban',      match: /\b(apixaban|eliquis)\b/i },
  { key: 'rivaroxaban',   display: 'rivaroxaban',   match: /\b(rivaroxaban|xarelto)\b/i },
  { key: 'dabigatran',    display: 'dabigatran',    match: /\b(dabigatran|pradaxa)\b/i },

  // NSAIDs / aspirin
  { key: 'nsaid',         display: 'NSAID',         match: /\b(ibuprofen|advil|motrin|naproxen|aleve|ketorolac|toradol|diclofenac|voltaren|meloxicam|indomethacin|celecoxib|celebrex)\b/i },
  { key: 'aspirin',       display: 'aspirin',       match: /\b(aspirin|asa|acetylsalicylic acid)\b/i },

  // Serotonergic
  { key: 'ssri',          display: 'SSRI',          match: /\b(fluoxetine|prozac|sertraline|zoloft|paroxetine|paxil|citalopram|celexa|escitalopram|lexapro|fluvoxamine|luvox)\b/i },
  { key: 'snri',          display: 'SNRI',          match: /\b(venlafaxine|effexor|duloxetine|cymbalta|desvenlafaxine|pristiq|milnacipran|savella)\b/i },
  { key: 'maoi',          display: 'MAOI',          match: /\b(phenelzine|nardil|tranylcypromine|parnate|isocarboxazid|marplan|selegiline|emsam|rasagiline|azilect|linezolid|zyvox|methylene blue)\b/i },
  { key: 'tramadol',      display: 'tramadol',      match: /\b(tramadol|ultram|conzip)\b/i },
  { key: 'triptan',       display: 'triptan',       match: /\b(sumatriptan|imitrex|rizatriptan|maxalt|zolmitriptan|zomig|eletriptan|relpax|frovatriptan|frova|naratriptan|amerge|almotriptan|axert)\b/i },

  // RAAS + potassium
  { key: 'acei',          display: 'ACE inhibitor', match: /\b(lisinopril|prinivil|zestril|enalapril|vasotec|ramipril|altace|benazepril|lotensin|captopril|capoten|quinapril|accupril|fosinopril|monopril|trandolapril|mavik|perindopril|aceon)\b/i },
  { key: 'arb',           display: 'ARB',           match: /\b(losartan|cozaar|valsartan|diovan|olmesartan|benicar|irbesartan|avapro|candesartan|atacand|telmisartan|micardis|azilsartan|edarbi)\b/i },
  { key: 'potassium',     display: 'potassium supplement', match: /\b(potassium chloride|kcl|klor[-\s]?con|k[-\s]?dur|micro[-\s]?k)\b/i },
  { key: 'spironolactone',display: 'spironolactone',match: /\b(spironolactone|aldactone|eplerenone|inspra)\b/i },
  { key: 'lithium',       display: 'lithium',       match: /\b(lithium|lithobid|eskalith)\b/i },
  { key: 'thiazide',      display: 'thiazide diuretic', match: /\b(hydrochlorothiazide|hctz|chlorthalidone|indapamide|metolazone|zaroxolyn)\b/i },

  // PDE5 + nitrates
  { key: 'pde5',          display: 'PDE5 inhibitor',match: /\b(sildenafil|viagra|revatio|tadalafil|cialis|adcirca|vardenafil|levitra|avanafil|stendra)\b/i },
  { key: 'nitrate',       display: 'nitrate',       match: /\b(nitroglycerin|nitrostat|nitro[-\s]?bid|isosorbide|imdur|isordil|amyl nitrite)\b/i },

  // Cardiac
  { key: 'digoxin',       display: 'digoxin',       match: /\b(digoxin|lanoxin)\b/i },
  { key: 'amiodarone',    display: 'amiodarone',    match: /\b(amiodarone|cordarone|pacerone)\b/i },
  { key: 'verapamil',     display: 'verapamil',     match: /\b(verapamil|calan|verelan)\b/i },
  { key: 'diltiazem',     display: 'diltiazem',     match: /\b(diltiazem|cardizem|tiazac)\b/i },

  // Statins (CYP3A4-sensitive ones only — atorvastatin/rosuvastatin are
  // lower risk so excluded from the strict statin rule)
  { key: 'cyp3a4-statin', display: 'CYP3A4 statin', match: /\b(simvastatin|zocor|lovastatin|mevacor|altoprev)\b/i },
  { key: 'macrolide',     display: 'macrolide antibiotic', match: /\b(clarithromycin|biaxin|erythromycin|ery[-\s]?tab|telithromycin|ketek)\b/i },
  { key: 'azole-antifung',display: 'azole antifungal', match: /\b(itraconazole|sporanox|ketoconazole|nizoral|fluconazole|diflucan|posaconazole|noxafil|voriconazole|vfend)\b/i },

  // Antiplatelet
  { key: 'clopidogrel',   display: 'clopidogrel',   match: /\b(clopidogrel|plavix)\b/i },
  { key: 'omeprazole',    display: 'omeprazole',    match: /\b(omeprazole|prilosec|esomeprazole|nexium)\b/i },

  // Methotrexate combos
  { key: 'methotrexate',  display: 'methotrexate',  match: /\b(methotrexate|trexall|otrexup|rasuvo)\b/i },
  { key: 'sulfa-abx',     display: 'sulfa antibiotic', match: /\b(trimethoprim[-\s/]?sulfamethoxazole|bactrim|septra|tmp[-\s/]?smx|sulfamethoxazole)\b/i },

  // Allopurinol combos
  { key: 'allopurinol',   display: 'allopurinol',   match: /\b(allopurinol|zyloprim|aloprim)\b/i },
  { key: 'azathioprine',  display: 'azathioprine',  match: /\b(azathioprine|imuran|6[-\s]?mercaptopurine|mercaptopurine|purinethol)\b/i },

  // Theophylline + cipro
  { key: 'theophylline',  display: 'theophylline',  match: /\b(theophylline|theo[-\s]?24|theochron|elixophyllin)\b/i },
  { key: 'fluoroquinolone',display: 'fluoroquinolone', match: /\b(ciprofloxacin|cipro|levofloxacin|levaquin|moxifloxacin|avelox|ofloxacin|floxin)\b/i },

  // Metformin + contrast
  { key: 'metformin',     display: 'metformin',     match: /\b(metformin|glucophage|fortamet|riomet|glumetza)\b/i },
  { key: 'iv-contrast',   display: 'IV iodinated contrast', match: /\b(iv (iodinated )?contrast|iohexol|omnipaque|iopamidol|isovue|ioversol|optiray|iodixanol|visipaque)\b/i },

  // MAOI sympathomimetic
  { key: 'sympathomimetic',display: 'sympathomimetic', match: /\b(pseudoephedrine|sudafed|phenylephrine|ephedrine)\b/i },

  // Carbamazepine + macrolides (covered by macrolide rule via cross-reference)
  { key: 'carbamazepine', display: 'carbamazepine', match: /\b(carbamazepine|tegretol|carbatrol|equetro)\b/i },
];

const RULES: InteractionRule[] = [
  // Warfarin combos — all major bleeding risk
  { a: 'warfarin', b: 'nsaid',       severity: 'major', mechanism: 'Additive bleeding risk + warfarin protein-binding displacement.', recommendation: 'Avoid the combination if possible. If NSAID is essential, use shortest course + monitor INR within 3-5 days.' },
  { a: 'warfarin', b: 'aspirin',     severity: 'major', mechanism: 'Additive antiplatelet + anticoagulant effect.', recommendation: 'Only co-prescribe with a clear indication (e.g. mechanical valve, recent ACS). Monitor INR and signs of bleeding.' },
  { a: 'warfarin', b: 'amiodarone',  severity: 'major', mechanism: 'Amiodarone inhibits warfarin metabolism (CYP2C9/3A4) — INR rises sharply.', recommendation: 'Empirically reduce warfarin by 30-50% and recheck INR within 5-7 days.' },
  { a: 'warfarin', b: 'azole-antifung', severity: 'major', mechanism: 'Azoles (esp. fluconazole) inhibit CYP2C9 — markedly elevates INR.', recommendation: 'Reduce warfarin dose at initiation and monitor INR within 3-5 days.' },
  { a: 'warfarin', b: 'sulfa-abx',   severity: 'major', mechanism: 'Bactrim/TMP-SMX inhibits CYP2C9 and displaces warfarin — high bleeding risk.', recommendation: 'Use alternative antibiotic if possible. If unavoidable, monitor INR within 3-5 days.' },
  { a: 'warfarin', b: 'macrolide',   severity: 'major', mechanism: 'CYP3A4 inhibition raises warfarin levels.', recommendation: 'Monitor INR; consider azithromycin (lower interaction risk) instead.' },

  // Apixaban/rivaroxaban/dabigatran + NSAIDs
  { a: 'apixaban',    b: 'nsaid',    severity: 'major', mechanism: 'Additive bleeding risk with DOAC + NSAID.', recommendation: 'Avoid if possible; consider acetaminophen.' },
  { a: 'rivaroxaban', b: 'nsaid',    severity: 'major', mechanism: 'Additive bleeding risk with DOAC + NSAID.', recommendation: 'Avoid if possible; consider acetaminophen.' },
  { a: 'dabigatran',  b: 'nsaid',    severity: 'major', mechanism: 'Additive bleeding risk with DOAC + NSAID.', recommendation: 'Avoid if possible; consider acetaminophen.' },

  // Serotonin syndrome combos
  { a: 'ssri', b: 'maoi',     severity: 'major', mechanism: 'Serotonin syndrome — risk persists during the MAOI 14-day washout.', recommendation: 'Contraindicated. Wait at least 14 days between agents (5 weeks after fluoxetine).' },
  { a: 'snri', b: 'maoi',     severity: 'major', mechanism: 'Serotonin syndrome via additive serotonergic effect.', recommendation: 'Contraindicated. Observe washout intervals.' },
  { a: 'ssri', b: 'tramadol', severity: 'major', mechanism: 'Additive serotonergic effect + tramadol seizure risk.', recommendation: 'Avoid if possible; if essential, use lowest tramadol dose and monitor for tremor, hyperreflexia, agitation.' },
  { a: 'snri', b: 'tramadol', severity: 'major', mechanism: 'Additive serotonergic effect + tramadol seizure risk.', recommendation: 'Avoid if possible; monitor for serotonin syndrome.' },
  { a: 'ssri', b: 'triptan',  severity: 'moderate', mechanism: 'Per FDA labeling, theoretical serotonin syndrome risk.', recommendation: 'Counsel patient on symptoms; intermittent triptan use generally tolerated.' },

  // RAAS + potassium
  { a: 'acei', b: 'potassium',      severity: 'major', mechanism: 'Hyperkalemia risk — ACE inhibitor reduces renal K+ excretion.', recommendation: 'Check baseline K+ and creatinine; recheck within 1-2 weeks of initiating either agent.' },
  { a: 'acei', b: 'spironolactone', severity: 'major', mechanism: 'Hyperkalemia risk (esp. with renal impairment).', recommendation: 'Monitor K+ and creatinine within 1-2 weeks and periodically thereafter.' },
  { a: 'acei', b: 'arb',            severity: 'major', mechanism: 'Dual RAAS blockade — increased hyperkalemia, hypotension, and AKI risk without mortality benefit.', recommendation: 'Avoid combination outside of specialist-managed heart failure.' },
  { a: 'arb',  b: 'potassium',      severity: 'major', mechanism: 'Hyperkalemia risk via reduced aldosterone effect.', recommendation: 'Check K+ at baseline + within 2 weeks.' },
  { a: 'arb',  b: 'spironolactone', severity: 'major', mechanism: 'Additive hyperkalemia risk.', recommendation: 'Monitor K+ and creatinine.' },

  // Lithium
  { a: 'lithium', b: 'nsaid',    severity: 'major', mechanism: 'NSAIDs reduce renal lithium clearance — lithium toxicity risk.', recommendation: 'Avoid chronic NSAID use; if necessary, recheck lithium level within 5-7 days.' },
  { a: 'lithium', b: 'acei',     severity: 'major', mechanism: 'ACE inhibitors reduce renal lithium clearance.', recommendation: 'Recheck lithium level within 7-10 days of initiating either agent.' },
  { a: 'lithium', b: 'thiazide', severity: 'major', mechanism: 'Thiazides increase lithium reabsorption — sharp rise in lithium level.', recommendation: 'Avoid if possible. If used, halve lithium dose and monitor level closely.' },

  // PDE5 + nitrate — absolute contraindication
  { a: 'pde5', b: 'nitrate', severity: 'major', mechanism: 'Profound, life-threatening hypotension from synergistic vasodilation.', recommendation: 'CONTRAINDICATED. Allow at least 24h (sildenafil/vardenafil) or 48h (tadalafil) between agents.' },

  // Digoxin
  { a: 'digoxin', b: 'amiodarone', severity: 'major', mechanism: 'Amiodarone displaces digoxin and inhibits P-glycoprotein — digoxin toxicity.', recommendation: 'Reduce digoxin dose by 50% and recheck digoxin level within 7-10 days.' },
  { a: 'digoxin', b: 'verapamil',  severity: 'major', mechanism: 'Verapamil raises digoxin levels via P-glycoprotein inhibition.', recommendation: 'Reduce digoxin dose by 30-50% and monitor level.' },
  { a: 'digoxin', b: 'diltiazem',  severity: 'moderate', mechanism: 'Diltiazem modestly raises digoxin levels.', recommendation: 'Check digoxin level within 1-2 weeks.' },

  // Statins + CYP3A4 inhibitors
  { a: 'cyp3a4-statin', b: 'macrolide',      severity: 'major', mechanism: 'CYP3A4 inhibition by clarithromycin/erythromycin raises statin levels — rhabdomyolysis risk.', recommendation: 'Hold simvastatin/lovastatin during the antibiotic course, or switch antibiotic to azithromycin.' },
  { a: 'cyp3a4-statin', b: 'azole-antifung', severity: 'major', mechanism: 'CYP3A4 inhibition by azole antifungals — rhabdomyolysis risk.', recommendation: 'Hold simvastatin/lovastatin during the antifungal course.' },

  // Clopidogrel + omeprazole
  { a: 'clopidogrel', b: 'omeprazole', severity: 'moderate', mechanism: 'Omeprazole inhibits CYP2C19 conversion of clopidogrel to its active metabolite — reduced antiplatelet effect.', recommendation: 'Use pantoprazole or famotidine instead.' },

  // Methotrexate combos
  { a: 'methotrexate', b: 'nsaid',    severity: 'major', mechanism: 'NSAIDs reduce methotrexate clearance — bone marrow suppression and renal toxicity.', recommendation: 'Avoid concurrent NSAIDs with high-dose MTX; for low-dose weekly MTX, monitor CBC and creatinine.' },
  { a: 'methotrexate', b: 'sulfa-abx', severity: 'major', mechanism: 'Bactrim displaces methotrexate from protein binding + additive antifolate effect — severe myelosuppression.', recommendation: 'Use alternative antibiotic.' },

  // Allopurinol + azathioprine
  { a: 'allopurinol', b: 'azathioprine', severity: 'major', mechanism: 'Allopurinol inhibits xanthine oxidase — azathioprine/6-MP accumulation causes severe myelosuppression.', recommendation: 'Reduce azathioprine dose by 75% or avoid combination.' },

  // Theophylline + fluoroquinolone
  { a: 'theophylline', b: 'fluoroquinolone', severity: 'major', mechanism: 'Ciprofloxacin inhibits CYP1A2 — theophylline toxicity (seizures, arrhythmia).', recommendation: 'Reduce theophylline dose by ~50% and monitor level.' },

  // Metformin + IV contrast
  { a: 'metformin', b: 'iv-contrast', severity: 'major', mechanism: 'Risk of contrast-induced AKI with metformin accumulation — lactic acidosis.', recommendation: 'Hold metformin at the time of contrast administration; resume after 48h if renal function stable.' },

  // MAOI + sympathomimetic
  { a: 'maoi', b: 'sympathomimetic', severity: 'major', mechanism: 'Hypertensive crisis from unopposed catecholamine release.', recommendation: 'Contraindicated. Avoid OTC decongestants entirely.' },

  // Carbamazepine + macrolide
  { a: 'carbamazepine', b: 'macrolide', severity: 'major', mechanism: 'Macrolide CYP3A4 inhibition raises carbamazepine levels — ataxia, diplopia, vomiting.', recommendation: 'Switch to azithromycin or doxycycline.' },
];

// Pre-index the rules by sorted key-pair so lookup is O(1) per pair.
const RULE_INDEX: Map<string, InteractionRule> = new Map();
for (const r of RULES) {
  const [k1, k2] = [r.a, r.b].sort();
  RULE_INDEX.set(`${k1}|${k2}`, r);
}

function ingredientFor(text: string): IngredientRule | undefined {
  for (const ing of INGREDIENTS) {
    if (ing.match.test(text)) return ing;
  }
  return undefined;
}

/** Look up clinically actionable interactions among a list of currently
 *  active medications. Returns at most one alert per ingredient pair —
 *  deduped by sorted key, so order doesn't matter. */
export function findInteractions(meds: ActiveMed[]): DrugInteractionAlert[] {
  // First map each med to its ingredient (if recognized).
  const resolved: { med: ActiveMed; ing: IngredientRule }[] = [];
  for (const m of meds) {
    const ing = ingredientFor(m.text);
    if (ing) resolved.push({ med: m, ing });
  }

  const seen = new Set<string>();
  const alerts: DrugInteractionAlert[] = [];
  for (let i = 0; i < resolved.length; i++) {
    for (let j = i + 1; j < resolved.length; j++) {
      const a = resolved[i].ing;
      const b = resolved[j].ing;
      if (a.key === b.key) continue; // same ingredient — not an interaction
      const [k1, k2] = [a.key, b.key].sort();
      const id = `${k1}+${k2}`;
      if (seen.has(id)) continue;
      const rule = RULE_INDEX.get(`${k1}|${k2}`);
      if (!rule) continue;
      seen.add(id);
      const drugA = k1 === a.key ? a.display : b.display;
      const drugB = k1 === a.key ? b.display : a.display;
      alerts.push({
        id,
        severity: rule.severity,
        drugA,
        drugB,
        mechanism: rule.mechanism,
        recommendation: rule.recommendation,
      });
    }
  }
  // Major first, then alphabetical by id for stable ordering.
  alerts.sort((x, y) => {
    if (x.severity !== y.severity) return x.severity === 'major' ? -1 : 1;
    return x.id.localeCompare(y.id);
  });
  return alerts;
}

/** Convenience: filter Comprehend RxNorm output down to "currently
 *  active" meds (neither negated nor past-history). Pipeline uses this
 *  before calling findInteractions(). */
export function activeMedsFromComprehend<T extends ActiveMed & { negated: boolean; pastHistory: boolean }>(
  rx: T[],
): ActiveMed[] {
  return rx
    .filter((r) => !r.negated && !r.pastHistory)
    .map((r) => ({ text: r.text, rxcui: r.rxcui }));
}
