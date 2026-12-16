export const ICON = {
  safe: 'M5 12l5 5 9-10',
  caution: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  expert: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v5M12 16h.01',
  locked: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  unlisted: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  plus: 'M12 5v14M5 12h14',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
} as const;

export type RiskKey = 'safe' | 'caution' | 'expert' | 'locked' | 'unlisted';

export const RISK_LABEL: Record<RiskKey, string> = {
  safe: 'Safe',
  caution: 'Caution',
  expert: 'Expert',
  locked: 'Sealed',
  unlisted: 'Unlisted',
};

export const FEATS: [string, string][] = [
  ['bixby', 'Bixby'],
  ['gemini', 'Gemini'],
  ['dex', 'DeX'],
  ['foldable', 'Foldable'],
  ['samsung-pay', 'Samsung Pay'],
];

/** Map a feature tag from the DB to the picker key. */
export function featKey(tag: string): string | null {
  const t = tag.toLowerCase();
  if (t.includes('pay')) return 'samsung-pay';
  if (t.includes('dex')) return 'dex';
  if (t.includes('fold')) return 'foldable';
  if (t.includes('bixby')) return 'bixby';
  if (t.includes('gemini')) return 'gemini';
  return null;
}

export function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg className={className ?? 'ic'} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
