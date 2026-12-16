import { useMemo, useState } from 'react';
import type { PackageInfo } from '../ui/api';
import { ICON, RISK_LABEL, FEATS, featKey, Icon, type RiskKey } from '../ui/icons';

const riskOf = (r: string): RiskKey =>
  r === 'safe' || r === 'caution' || r === 'expert' || r === 'locked' ? r : 'unlisted';

const CROSS_LABEL: Record<string, string> = {
  agree: 'independent list agrees',
  stricter: 'lists differ · stricter rating shown',
  none: 'no independent rating',
};

// Orbit positions for up to 11 nodes (percent of the orbit box), ordered by risk zone.
const ORBIT_POS = [
  { x: '50%', y: '41%' }, { x: '59.5%', y: '54.5%' }, { x: '40.5%', y: '54.5%' },
  { x: '8.5%', y: '39%' }, { x: '87%', y: '28.5%' }, { x: '91%', y: '61%' },
  { x: '61%', y: '19%' }, { x: '66.5%', y: '78.5%' }, { x: '20%', y: '64%' },
  { x: '31%', y: '23%' }, { x: '42%', y: '71.5%' },
];

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'system', label: 'System' },
  { key: 'user', label: 'User' },
  { key: 'disabled', label: 'Disabled' },
  { key: 'safe', label: 'Safe' },
  { key: 'caution', label: 'Caution' },
  { key: 'expert', label: 'Expert' },
];

type FilterKey = 'all' | 'system' | 'user' | 'disabled' | 'safe' | 'caution' | 'expert';

function passesFilter(p: PackageInfo, f: FilterKey): boolean {
  switch (f) {
    case 'system': return p.system;
    case 'user': return p.user;
    case 'disabled': return p.disabled;
    case 'safe': return p.risk === 'safe';
    case 'caution': return p.risk === 'caution';
    case 'expert': return p.risk === 'expert';
    default: return true;
  }
}

export function MapScreen(props: {
  packages: PackageInfo[];
  selected: Set<string>;
  features: Set<string>;
  toggle: (pkg: string) => void;
  addToPlan: (pkgs: string[]) => void;
  setFeatures: (f: Set<string>) => void;
  onReview: (mode: 'remove' | 'disable') => void;
  connected: boolean;
}) {
  const { packages, selected, features, toggle, addToPlan, setFeatures, onReview, connected } = props;
  const [view, setView] = useState<'orbit' | 'list'>('list');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [featOpen, setFeatOpen] = useState(false);
  const [focusId, setFocusId] = useState<string>('');

  const featureSet = useMemo(() => {
    const want = new Set(features);
    const keep = new Set<string>();
    for (const p of packages) {
      if (p.featureTags.some((t) => { const k = featKey(t); return k && want.has(k); })) keep.add(p.packageName);
    }
    return keep;
  }, [packages, features]);

  const isProt = (p: PackageInfo) => featureSet.has(p.packageName);
  const can = (p: PackageInfo) => p.risk !== 'locked' && !isProt(p) && !p.disabled;

  const q = query.toLowerCase();
  const hit = (p: PackageInfo) => (!q || (p.name + ' ' + p.packageName).toLowerCase().includes(q)) && passesFilter(p, filter);

  const focus = packages.find((p) => p.packageName === focusId) ?? packages[0] ?? null;

  const selectedList = packages.filter((p) => selected.has(p.packageName) && can(p));

  // Suggestions: safe-rated, not locked/protected, and nothing installed depends on them.
  const dependents = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of packages) for (const dep of p.dependsOn) m.set(dep, [...(m.get(dep) ?? []), p.packageName]);
    return m;
  }, [packages]);
  const suggestions = packages.filter((p) => {
    if (p.risk !== 'safe') return false;
    if (p.disabled) return false;
    if (isProt(p)) return false;
    const needed = [...(p.neededBy ?? []), ...(dependents.get(p.packageName) ?? [])];
    if (needed.some((n) => packages.some((a) => a.packageName === n))) return false;
    return true;
  });

  const orbitNodes = packages.slice(0, ORBIT_POS.length).map((p, i) => ({ p, pos: ORBIT_POS[i] }));

  const detail = focus
    ? {
        risk: riskOf(focus.risk),
        name: focus.name,
        pkg: focus.packageName,
        desc: focus.description || 'Not in the package database. Leave it alone unless you know what it is.',
        type: focus.system ? 'System app' : 'User app',
        depends: focus.dependsOn.length ? focus.dependsOn.join(', ') : 'Nothing listed',
        needed: focus.neededBy.length ? focus.neededBy.join(', ') : 'Nothing listed',
        featLabel: focus.featureTags.length ? focus.featureTags.join(', ') : 'None',
        source: focus.source || 'unknown',
        cross: focus.crossCheck ? CROSS_LABEL[focus.crossCheck] : 'no independent rating',
        blocked: !can(focus),
        why:
          focus.risk === 'locked' ? 'Sealed. Removing it can break the phone, so it can never be selected.'
            : focus.risk === 'unlisted' ? 'Unknown app. Leave it alone.'
              : focus.disabled ? 'Already disabled. Restore it from Rewind.'
                : isProt(focus) ? 'Shielded because you use a matching feature.' : '',
        inPlan: selected.has(focus.packageName),
      }
    : null;

  return (
    <div className="stage">
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>
        <div className="wrap">
          <input className="in" style={{ width: 210, height: 38 }} aria-label="Search apps" placeholder="Find an app or package" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className={chip(view === 'orbit')} onClick={() => setView('orbit')}>Orbit</button>
          <button className={chip(view === 'list')} onClick={() => setView('list')}>List</button>
          <button className="chip" style={{ marginLeft: 'auto' }} onClick={() => setFeatOpen(!featOpen)}>Features I use · {FEATS.filter(([k]) => features.has(k)).length}</button>
        </div>

        <div className="wrap" role="group" aria-label="Filter apps">
          {FILTERS.map((f) => {
            const count = packages.filter((p) => passesFilter(p, f.key)).length;
            return (
              <button
                key={f.key}
                className={chip(filter === f.key)}
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
              >
                {f.label} <span className="mut">{count}</span>
              </button>
            );
          })}
        </div>

        {featOpen && (
          <div className="note">
            <p>Tick what you use. Those apps get a shield and cannot be selected.</p>
            <div className="wrap" style={{ marginTop: 8 }}>
              {FEATS.map(([k, label]) => (
                <button key={k} className={chip(features.has(k))} aria-pressed={features.has(k)} onClick={() => {
                  const next = new Set(features);
                  next.has(k) ? next.delete(k) : next.add(k);
                  setFeatures(next);
                }}>{label}</button>
              ))}
            </div>
          </div>
        )}

        {suggestions.length > 0 && (
          <div className="card" style={{ gap: 8, flex: '0 1 auto', minHeight: 0, maxHeight: '42%', overflow: 'auto' }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div>
                <h2>Suggested to remove · {suggestions.length}</h2>
                <p className="mut" style={{ fontSize: 12 }}>Rated safe, nothing installed depends on them. Nothing is pre-selected.</p>
              </div>
              <button className="btn pri" onClick={() => addToPlan(suggestions.map((p) => p.packageName))} disabled={!connected}>Add all to plan</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {suggestions.slice(0, 8).map((p) => (
                <button key={p.id} className="line" onClick={() => setFocusId(p.packageName)}>
                  <span className="dot k-safe" style={{ width: 28, height: 28 }}><Icon d={ICON.safe} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 700 }}>{p.name}</span>
                    <span className="mono mut" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.packageName}</span>
                    <span className="mut" style={{ display: 'block', fontSize: 11.5 }}>{(p.description || 'Rated safe to remove').slice(0, 120)}</span>
                  </span>
                  <span className="risk k-safe"><Icon d={ICON.safe} />Safe</span>
                </button>
              ))}
              {suggestions.length > 8 && <p className="mut" style={{ fontSize: 12, paddingLeft: 12 }}>+ {suggestions.length - 8} more in the list below.</p>}
            </div>
          </div>
        )}

        {view === 'orbit' && (
          <>
            <div className="orbitbox">
              <div className="orbit">
                <span className="ring" style={{ width: '98%', height: '98%', background: 'var(--zs)' }}></span>
                <span className="ring" style={{ width: '76%', height: '76%', background: 'var(--zc)' }}></span>
                <span className="ring" style={{ width: '55%', height: '55%', background: 'var(--ze)' }}></span>
                <span className="ring" style={{ width: '33%', height: '33%', background: 'var(--zl)' }}></span>
                <span className="zone k-safe" style={{ top: '4.5%' }}>SAFE</span>
                <span className="zone k-caution" style={{ top: '14.5%' }}>CAUTION</span>
                <span className="zone k-expert" style={{ top: '25%' }}>EXPERT</span>
                <span className="zone k-locked" style={{ top: '50%' }}>SEALED</span>
                {orbitNodes.map(({ p, pos }) => {
                  const risk = riskOf(p.risk);
                  const picked = selected.has(p.packageName) && can(p);
                  let cls = 'dot k-' + risk;
                  if (p.risk === 'locked') cls += ' sealed';
                  if (isProt(p)) cls += ' guard';
                  if (p.disabled) cls += ' gone';
                  if (picked) cls += ' picked';
                  if (focus && p.packageName === focus.packageName) cls += ' focus';
                  const tag = p.disabled ? 'disabled' : isProt(p) ? 'in use' : picked ? 'in plan' : '';
                  const icon = p.risk === 'locked' ? ICON.locked : isProt(p) ? ICON.shield : picked ? ICON.safe : risk === 'safe' ? ICON.plus : ICON[risk];
                  return (
                    <button key={p.id} className="node" style={{ left: pos.x, top: pos.y, opacity: hit(p) ? 1 : 0.2 }} onClick={() => setFocusId(p.packageName)} title={p.packageName} aria-label={`${p.name}, ${RISK_LABEL[risk]}${tag ? ', ' + tag : ''}`}>
                      <span className={cls}><Icon d={icon} /></span>
                      <span className="lbl">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mut" style={{ fontSize: 12, textAlign: 'center' }}>Further from the core means safer to remove. Unlisted apps are only in List: leave them alone.</p>
          </>
        )}

        {view === 'list' && (
          <div className="card" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 10, gap: 2 }}>
            {packages.filter(hit).map((p) => {
              const risk = riskOf(p.risk);
              return (
                <button key={p.id} className={focus && p.packageName === focus.packageName ? 'line on' : 'line'} onClick={() => setFocusId(p.packageName)}>
                  <span className={'dot k-' + risk} style={{ width: 32, height: 32 }}><Icon d={p.risk === 'locked' ? ICON.locked : isProt(p) ? ICON.shield : ICON[risk]} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 700 }}>{p.name} <span className="mut" style={{ fontWeight: 400, fontSize: 12 }}>{p.disabled ? 'disabled' : isProt(p) ? 'in use' : selected.has(p.packageName) ? 'in plan' : ''}</span></span>
                    <span className="mono mut" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.packageName}</span>
                  </span>
                  <span className={'risk k-' + risk}>{RISK_LABEL[risk]}</span>
                </button>
              );
            })}
            {packages.length === 0 && <p className="mut" style={{ padding: 24, textAlign: 'center' }}>No packages. Connect a phone.</p>}
            {packages.length > 0 && !packages.some(hit) && (
              <p className="mut" style={{ padding: 24, textAlign: 'center' }}>
                Nothing matches {query ? `“${query}”` : 'this filter'}.
              </p>
            )}
          </div>
        )}

        {selectedList.length > 0 && (
          <div className="tray">
            <span style={{ flex: 1, minWidth: 180 }}>
              <b>{selectedList.length} in your plan</b><br />
              <span style={{ fontSize: 12 }}>{selectedList.map((p) => p.name).join(', ')}</span>
            </span>
            <button className="btn" style={{ color: 'var(--ink)' }} onClick={() => onReview('disable')} disabled={!connected}>Disable instead</button>
            <button className="btn pri" onClick={() => onReview('remove')} disabled={!connected}>Review removal</button>
          </div>
        )}
      </div>

      <aside className="card insp">
        {detail ? (
          <>
            <span className={'risk k-' + detail.risk}><Icon d={ICON[detail.risk]} />{RISK_LABEL[detail.risk]}</span>
            <h2 style={{ fontSize: 24, fontWeight: 300 }}>{detail.name}</h2>
            <p className="mono mut">{detail.pkg}</p>
            <p>{detail.desc}</p>
            <div>
              <div className="kv"><span className="mut">Type</span><span>{detail.type}</span></div>
              <div className="kv"><span className="mut">Needs</span><span>{detail.depends}</span></div>
              <div className="kv"><span className="mut">Needed by</span><span>{detail.needed}</span></div>
              <div className="kv"><span className="mut">Feature</span><span>{detail.featLabel}</span></div>
              <div className="kv"><span className="mut">Source</span><span>{detail.source}</span></div>
              <div className="kv"><span className="mut">Cross-check</span><span>{detail.cross}</span></div>
            </div>
            {focus && focus.neededBy.length > 0 && <p className="note caution">{focus.neededBy.join(', ')} may stop working without this.</p>}
            {detail.blocked && detail.why && <p className="note">{detail.why}</p>}
            {focus && can(focus) && (
              <button className={detail.inPlan ? 'btn' : 'btn pri'} style={{ marginTop: 'auto', flex: 'none' }} onClick={() => toggle(focus.packageName)}>
                {detail.inPlan ? 'Take out of plan' : 'Add to plan'}
              </button>
            )}
          </>
        ) : (
          <p className="mut">Connect a phone to inspect apps.</p>
        )}
      </aside>
    </div>
  );
}

function chip(on: boolean): string { return on ? 'chip on' : 'chip'; }
