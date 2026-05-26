import { readFile } from 'node:fs/promises';

const fixturePath = process.argv[2] ?? 'eval/fixtures/clinical-eval.jsonl';

function getPath(obj, path) {
  return path.split('.').reduce((acc, key) => {
    if (acc == null) return undefined;
    if (key.endsWith('[]')) {
      const k = key.slice(0, -2);
      return Array.isArray(acc[k]) ? acc[k] : [];
    }
    return acc[key];
  }, obj);
}

function flattenText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(flattenText).join('\n');
  if (typeof value === 'object') return Object.values(value).map(flattenText).join('\n');
  return String(value);
}

function assertHasSources(caseId, soap, path, failures) {
  const value = getPath(soap, path);
  if (path.endsWith('Sources')) {
    if (!Array.isArray(value) || value.length === 0) {
      failures.push(`${caseId}: missing citation sources at ${path}`);
    }
    return;
  }
  if (Array.isArray(value) && value.length === 0) {
    failures.push(`${caseId}: expected non-empty value at ${path}`);
  }
}

const raw = await readFile(fixturePath, 'utf8');
const cases = raw.split(/\n+/).filter(Boolean).map((line) => JSON.parse(line));
const failures = [];

for (const c of cases) {
  const allSoapText = flattenText(c.soap).toLowerCase();
  for (const term of c.requiredTerms ?? []) {
    if (!allSoapText.includes(term.toLowerCase())) {
      failures.push(`${c.id}: required term not found: ${term}`);
    }
  }
  for (const term of c.forbiddenTerms ?? []) {
    if (allSoapText.includes(term.toLowerCase())) {
      failures.push(`${c.id}: forbidden term found: ${term}`);
    }
  }
  for (const path of c.requiredCitationPaths ?? []) {
    assertHasSources(c.id, c.soap, path, failures);
  }
}

if (failures.length > 0) {
  console.error(`Clinical eval failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Clinical eval passed (${cases.length} case${cases.length === 1 ? '' : 's'}).`);

