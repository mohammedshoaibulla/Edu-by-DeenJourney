export type IncomeBracketFilter =
  | 'all'
  | 'up_to_1l'
  | '1l_to_1_8l'
  | '1_8l_to_2_5l'
  | '2_5l_to_3l'
  | 'above_3l';

export type AcademicScoreFilter =
  | 'all'
  | '90_plus'
  | '75_to_89'
  | '60_to_74'
  | '50_to_59'
  | 'below_50';

export const INCOME_BRACKET_OPTIONS: {
  id: IncomeBracketFilter;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
}[] = [
  { id: 'all', label: 'All Income Brackets', shortLabel: 'All Incomes', min: 0, max: Infinity },
  { id: 'up_to_1l', label: 'Up to ₹1,00,000 / yr', shortLabel: '≤ ₹1L', min: 0, max: 100000 },
  {
    id: '1l_to_1_8l',
    label: '₹1,00,001 – ₹1,80,000 / yr',
    shortLabel: '₹1L – ₹1.8L',
    min: 100001,
    max: 180000,
  },
  {
    id: '1_8l_to_2_5l',
    label: '₹1,80,001 – ₹2,50,000 / yr',
    shortLabel: '₹1.8L – ₹2.5L',
    min: 180001,
    max: 250000,
  },
  {
    id: '2_5l_to_3l',
    label: '₹2,50,001 – ₹3,00,000 / yr',
    shortLabel: '₹2.5L – ₹3L',
    min: 250001,
    max: 300000,
  },
  {
    id: 'above_3l',
    label: 'Above ₹3,00,000 / yr',
    shortLabel: '> ₹3L',
    min: 300001,
    max: Infinity,
  },
];

export const ACADEMIC_SCORE_OPTIONS: {
  id: AcademicScoreFilter;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
}[] = [
  { id: 'all', label: 'All Academic Scores', shortLabel: 'All Scores', min: 0, max: 100 },
  { id: '90_plus', label: '90% & Above (Distinction)', shortLabel: '90%+', min: 90, max: 100 },
  { id: '75_to_89', label: '75% – 89% (First Class)', shortLabel: '75–89%', min: 75, max: 89.99 },
  { id: '60_to_74', label: '60% – 74% (Second Class)', shortLabel: '60–74%', min: 60, max: 74.99 },
  { id: '50_to_59', label: '50% – 59% (Pass / Eligible)', shortLabel: '50–59%', min: 50, max: 59.99 },
  { id: 'below_50', label: 'Below 50%', shortLabel: '< 50%', min: 0, max: 49.99 },
];

export function matchesIncomeBracket(
  annualIncome: number,
  bracket: IncomeBracketFilter
): boolean {
  if (bracket === 'all') return true;
  const opt = INCOME_BRACKET_OPTIONS.find((o) => o.id === bracket);
  if (!opt) return true;
  const val = Number(annualIncome || 0);
  if (val <= 0) return false;
  return val >= opt.min && val <= opt.max;
}

export function matchesAcademicScore(
  scorePct: number,
  bracket: AcademicScoreFilter
): boolean {
  if (bracket === 'all') return true;
  const opt = ACADEMIC_SCORE_OPTIONS.find((o) => o.id === bracket);
  if (!opt) return true;
  const val = Number(scorePct || 0);
  if (bracket === 'below_50') return val > 0 && val < 50;
  return val >= opt.min && val <= opt.max;
}

/**
 * Checks whether a Scholarship Tier (defined by its maxAnnualIncome cap)
 * can cover a student whose family falls into the selected income bracket.
 */
export function matchesTierIncomeBracket(
  tierMaxAnnualIncome: number,
  bracket: IncomeBracketFilter
): boolean {
  if (bracket === 'all') return true;
  const opt = INCOME_BRACKET_OPTIONS.find((o) => o.id === bracket);
  if (!opt) return true;
  if (bracket === 'above_3l') return tierMaxAnnualIncome > 300000;
  // A tier is relevant to this bracket if its max cap is >= the lower bound of the bracket
  // (e.g. a ₹2,50,000 tier covers students earning ₹1.8L–₹2.5L and also those earning ≤ ₹1L).
  return tierMaxAnnualIncome >= opt.min;
}

export function getScoreBracketMinimum(bracket: AcademicScoreFilter): number | null {
  if (bracket === 'all') return null;
  const opt = ACADEMIC_SCORE_OPTIONS.find((o) => o.id === bracket);
  return opt ? opt.min : null;
}

export function getScoreBracketMidpoint(bracket: AcademicScoreFilter): number | null {
  if (bracket === 'all') return null;
  if (bracket === '90_plus') return 95;
  if (bracket === '75_to_89') return 82;
  if (bracket === '60_to_74') return 67;
  if (bracket === '50_to_59') return 55;
  return 45;
}
