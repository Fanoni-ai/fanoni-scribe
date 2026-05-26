import { describe, it, expect } from 'vitest';
import { findInteractions, activeMedsFromComprehend } from './drug-interactions.js';

describe('drug-interactions', () => {
  describe('findInteractions', () => {
    it('returns empty when no meds match the catalogue', () => {
      const alerts = findInteractions([
        { text: 'tylenol 650 mg q6h prn' },
        { text: 'multivitamin daily' },
      ]);
      expect(alerts).toEqual([]);
    });

    it('returns empty when only one ingredient is present', () => {
      const alerts = findInteractions([{ text: 'warfarin 5 mg daily' }]);
      expect(alerts).toEqual([]);
    });

    it('flags warfarin + ibuprofen as a major interaction', () => {
      const alerts = findInteractions([
        { text: 'warfarin 5 mg daily' },
        { text: 'ibuprofen 600 mg q8h prn pain' },
      ]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].severity).toBe('major');
      expect(alerts[0].id).toBe('nsaid+warfarin');
      expect(alerts[0].drugA).toBeDefined();
      expect(alerts[0].drugB).toBeDefined();
      expect(alerts[0].mechanism).toMatch(/bleeding/i);
    });

    it('detects the interaction regardless of med order', () => {
      const a = findInteractions([
        { text: 'warfarin 5 mg' },
        { text: 'ibuprofen 600 mg' },
      ]);
      const b = findInteractions([
        { text: 'ibuprofen 600 mg' },
        { text: 'warfarin 5 mg' },
      ]);
      expect(a[0].id).toBe(b[0].id);
    });

    it('matches brand names (Coumadin -> warfarin, Advil -> NSAID)', () => {
      const alerts = findInteractions([
        { text: 'Coumadin 5 mg daily' },
        { text: 'Advil 400 mg q6h' },
      ]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].severity).toBe('major');
    });

    it('flags PDE5 + nitrate as contraindicated', () => {
      const alerts = findInteractions([
        { text: 'sildenafil 50 mg prn' },
        { text: 'nitroglycerin 0.4 mg SL prn chest pain' },
      ]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].mechanism).toMatch(/hypotension/i);
      expect(alerts[0].recommendation).toMatch(/CONTRAINDICATED/);
    });

    it('flags SSRI + tramadol (serotonin syndrome)', () => {
      const alerts = findInteractions([
        { text: 'sertraline 50 mg daily' },
        { text: 'tramadol 50 mg q6h prn' },
      ]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].mechanism).toMatch(/serotonergic|serotonin/i);
    });

    it('flags ACE + spironolactone (hyperkalemia)', () => {
      const alerts = findInteractions([
        { text: 'lisinopril 20 mg daily' },
        { text: 'spironolactone 25 mg daily' },
      ]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].mechanism).toMatch(/hyperkalemia|potassium/i);
    });

    it('does not double-report a single ingredient pair when multiple brand names of one ingredient appear', () => {
      const alerts = findInteractions([
        { text: 'warfarin 5 mg' },
        { text: 'Coumadin 5 mg' },           // same ingredient — not an interaction
        { text: 'ibuprofen 400 mg' },
      ]);
      expect(alerts).toHaveLength(1);
    });

    it('orders major before moderate', () => {
      const alerts = findInteractions([
        { text: 'clopidogrel 75 mg' },        // moderate with omeprazole
        { text: 'omeprazole 20 mg' },
        { text: 'warfarin 5 mg' },            // major with ibuprofen
        { text: 'ibuprofen 600 mg' },
      ]);
      expect(alerts.length).toBeGreaterThanOrEqual(2);
      expect(alerts[0].severity).toBe('major');
      const lastMajorIdx = alerts.findIndex((a) => a.severity === 'moderate');
      if (lastMajorIdx > -1) {
        for (let i = 0; i < lastMajorIdx; i++) expect(alerts[i].severity).toBe('major');
      }
    });
  });

  describe('activeMedsFromComprehend', () => {
    it('filters out negated and past-history meds', () => {
      const out = activeMedsFromComprehend([
        { text: 'warfarin',   rxcui: '11289', negated: false, pastHistory: false },
        { text: 'ibuprofen',  rxcui: '5640',  negated: true,  pastHistory: false }, // "stop ibuprofen"
        { text: 'atorvastatin', rxcui: '83367', negated: false, pastHistory: true }, // PMH
      ]);
      expect(out).toHaveLength(1);
      expect(out[0].text).toBe('warfarin');
    });
  });
});
