import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type PackageInfo, type PlanPreview, type RunReport } from '../ui/api';
import { ICON, RISK_LABEL, featKey, Icon, type RiskKey } from '../ui/icons';

const riskOf = (r: string): RiskKey =>
  r === 'safe' || r === 'caution' || r === 'expert' || r === 'locked' ? r : 'unlisted';

export function Plan(props: {
  serial: string;
  connected: boolean;
  packages: PackageInfo[];
  selected: Set<string>;
  features: Set<string>;
  mode: 'remove' | 'disable';
  onBack: () => void;
  onDone: () => Promise<void>;
  onRewind: () => void;
}) {
  const { serial, connected, packages, selected, features, mode, onBack, onDone, onRewind } = props;
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [stage, setStage] = useState<'ready' | 'running' | 'done' | 'error'>('ready');
  const [report, setReport] = useState<RunReport | null>(null);
  const [reboot, setReboot] = useState(false);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedNames = useMemo(() => [...selected], [selected]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const p = await api.planBuild(serial, selectedNames, { features: [...features] });
        if (!cancelled) setPreview(p);
      } catch (e) {
        if (!cancelled) setStage('error');
      }
    })();
    return () => { cancelled = true; };
  }, [serial, selectedNames, features]);

  const changes = preview?.changes ?? [];
  const n = changes.length;
  const word = n === 1 ? ' app' : ' apps';
  const keptFeatures = packages.filter((p) => p.featureTags.some((t) => features.has(featKey(t) ?? '')));

  const run = async () => {
    setStage('running');
    setHolding(false);
    try {
      const rep = await api.planRun(serial, selectedNames, { features: [...features] });
      setReport(rep);
      setStage('done');
      await onDone();
    } catch {
      setStage('error');
    }
  };

  const holdStart = () => {
    if (stage === 'running' || n === 0 || !connected) return;
    setHolding(true);
    holdTimer.current = setTimeout(run, 1000);
  };
  const holdEnd = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (holding) setHolding(false);
  };

  const running = stage === 'running';
  const done = stage === 'done';
  const isError = stage === 'error';

  const title = done ? 'Done' : running ? 'Working. Keep it plugged in.' : 'Your plan';
  const sub = done ? 'Everything here can be undone from Rewind.' : 'Nothing runs until you hold the button below.';

  const resultFor = (pkg: string): { text: string; color: string } => {
    if (report) {
      const r = report.ran.find((x) => x.packageName === pkg);
      if (r) return r.ok ? { text: 'done', color: 'var(--safe)' } : { text: 'failed', color: 'var(--expert)' };
      const s = report.skipped.find((x) => x.packageName === pkg);
      if (s) return { text: 'skipped', color: 'var(--caution)' };
    }
    if (running) return { text: 'working…', color: 'var(--mut)' };
    return { text: 'queued', color: 'var(--mut)' };
  };

  const okCount = report ? report.ran.filter((r) => r.ok).length : 0;
  const total = report ? report.ran.length : n;

  return (
    <div className="stage">
      <div className="scroll" style={{ alignItems: 'center' }}>
        <div style={{ width: '100%', maxWidth: 860, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div><h1>{title}</h1><p className="mut">{sub}</p></div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {[
              { label: 'Snapshot', bar: done ? 'var(--safe)' : running ? 'var(--acc)' : 'var(--line)' },
              { label: mode === 'disable' ? 'Disable' : 'Remove', bar: done ? 'var(--safe)' : running ? 'var(--acc)' : 'var(--line)' },
              { label: 'Log', bar: done ? 'var(--safe)' : 'var(--line)' },
            ].map((s) => (
              <div key={s.label}>
                <div style={{ height: 6, borderRadius: 3, background: s.bar }}></div>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>{s.label}</span>
              </div>
            ))}
          </div>

          {isError && <p className="note expert"><b>Stopped: the snapshot could not be saved.</b> No apps were changed. Check free disk space and try again.</p>}
          {done && report && <p className="note safe"><b>{okCount} of {total} succeeded</b>{report.backupId ? <> · snapshot <span className="mono">{report.backupId}</span></> : null}</p>}

          <div className="card" style={{ gap: 0, padding: '8px 22px' }}>
            {changes.map((c) => {
              const p = packages.find((x) => x.packageName === c.packageName);
              const risk = riskOf(c.risk);
              const res = resultFor(c.packageName);
              return (
                <div className="row" key={c.packageName} style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>{p?.name ?? c.packageName}</b>
                    <div className="mono mut">{c.packageName}</div>
                  </div>
                  <span className={'risk k-' + risk}><Icon d={ICON[risk]} />{RISK_LABEL[risk]}</span>
                  <span style={{ width: 90, textAlign: 'right', fontWeight: 700, color: res.color }}>{res.text}</span>
                </div>
              );
            })}
            {n === 0 && <p className="mut" style={{ padding: '24px 0', textAlign: 'center' }}>Your plan is empty. Pick apps on the map.</p>}
            <div className="wrap" style={{ padding: '14px 0', justifyContent: 'space-between' }}>
              <span className="mut">Snapshot before changes: always on</span>
              <button className={chip(reboot)} aria-pressed={reboot} onClick={() => setReboot(!reboot)}>Reboot when done</button>
            </div>
          </div>

          {preview && preview.warnings.length > 0 && !done && (
            <p className="note expert"><b>Dependency warning.</b> {preview.warnings.map((w) => `${w.neededBy.join(', ')} needs ${w.packageName} and may stop working.`).join(' ')}</p>
          )}

          <div className="wrap">
            <span className="mut">Not touched:</span>
            {packages.filter((p) => p.risk === 'locked' || p.featureTags.some((t) => features.has(featKey(t) ?? ''))).slice(0, 5).map((p) => (
              <span key={p.id} className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--card)' }}>
                <Icon d={p.risk === 'locked' ? ICON.locked : ICON.shield} className="ic" />
                {p.name} · {p.risk === 'locked' ? 'sealed' : 'in use'}
              </span>
            ))}
          </div>

          <div className="wrap" style={{ justifyContent: 'space-between' }}>
            {!done ? (
              <>
                <button className="btn" onClick={onBack} disabled={running}>Back</button>
                <button
                  className="hold"
                  disabled={running || n === 0 || !connected}
                  onPointerDown={holdStart}
                  onPointerUp={holdEnd}
                  onPointerLeave={holdEnd}
                  onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) holdStart(); }}
                  onKeyUp={holdEnd}
                >
                  <span className={holding ? 'fill go' : 'fill'}></span>
                  <span className="holdtxt">{running ? 'Working…' : isError ? 'Hold to try again' : `Hold to ${mode} ${n}${word}`}</span>
                </button>
              </>
            ) : (
              <>
                <button className="btn" onClick={onRewind}>Undo from Rewind</button>
                <button className="btn pri" onClick={onBack}>Back to map</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function chip(on: boolean): string { return on ? 'chip on' : 'chip'; }
