import { useEffect, useMemo, useState } from 'react';
import { api, type AnalyseResult } from '../ui/api';

function gb(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));
}

function dur(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function Analyse(props: {
  serial: string;
  connected: boolean;
  run?: (serial: string) => Promise<AnalyseResult>;
}) {
  const { serial, connected } = props;
  const run = props.run ?? api.analyseRun;

  const [data, setData] = useState<AnalyseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSystem, setShowSystem] = useState(true);

  const scan = async () => {
    setBusy(true);
    setError(null);
    try { setData(await run(serial)); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (connected && serial && !data) void scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, serial]);

  const visible = useMemo(
    () => (data ? data.report.apps.filter((a) => showSystem || !a.system) : []),
    [data, showSystem],
  );

  const battery = useMemo(
    () => [...visible].filter((a) => a.batteryMah > 0).sort((a, b) => b.batteryMah - a.batteryMah).slice(0, 10),
    [visible],
  );
  const usage = useMemo(
    () => [...visible].filter((a) => a.usageMs > 0).sort((a, b) => b.usageMs - a.usageMs).slice(0, 10),
    [visible],
  );
  const maxBattery = battery[0]?.batteryMah ?? 1;
  const maxUsage = usage[0]?.usageMs ?? 1;

  if (!connected) {
    return (
      <div className="stage">
        <div className="scroll">
          <div className="card">
            <h1 style={{ fontSize: 38 }}>Analyse</h1>
            <p className="mut">Connect a phone first. This screen reads battery, usage and permissions from one device.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stage">
      <div className="scroll">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 38 }}>Analyse</h1>
            <p className="mut">What the phone is actually doing. Read-only — nothing on this screen changes anything.</p>
          </div>
          <div className="wrap">
            <label className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={showSystem} onChange={(e) => setShowSystem(e.target.checked)} aria-label="Include system apps" />
              Include system apps
            </label>
            <button className="btn pri" onClick={scan} disabled={busy}>{busy ? 'Reading…' : 'Scan again'}</button>
          </div>
        </div>

        {error && <p className="note expert">{error}</p>}
        {busy && !data && <p className="mut">Reading battery stats, usage and permissions. On a busy phone this takes a few seconds.</p>}

        {data && (
          <>
            <div className="ana-stats">
              <div className="ana-stat">
                <span className="ana-num">{data.report.drainMah != null ? `${Math.round(data.report.drainMah)}` : '—'}</span>
                <span className="mut">mAh used{data.report.capacityMah ? ` of ${data.report.capacityMah}` : ''}</span>
              </div>
              <div className="ana-stat">
                <span className="ana-num">{data.report.apps.length}</span>
                <span className="mut">apps read</span>
              </div>
              <div className="ana-stat">
                <span className="ana-num" style={{ color: data.findings.length ? 'var(--expert)' : 'var(--safe)' }}>{data.findings.length}</span>
                <span className="mut">worth checking</span>
              </div>
            </div>

            <div className="ana-risk">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                <h2 style={{ fontSize: 20 }}>Worth checking</h2>
                <span className="mut" style={{ fontSize: 11 }}>
                  patterns dangerous apps share — not a malware verdict
                </span>
              </div>

              {data.findings.length === 0 && (
                <p className="mut" style={{ fontSize: 13 }}>Nothing stands out. No app combines sideloading with sensitive access.</p>
              )}

              {data.findings.map((f, i) => (
                <div key={f.packageName} className={`ana-find ${f.level}`}>
                  <span className="ana-rank">{String(i + 1).padStart(2, '0')}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: 12.5, fontWeight: 700 }}>{f.packageName}</span>
                      <span className={`ana-pill ${f.level}`}>
                        {f.level === 'high' ? 'Look closely' : f.level === 'medium' ? 'Worth checking' : 'Minor'}
                      </span>
                    </div>
                    <div className="ana-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, f.score * 12)}%` }}></span></div>
                    <ul className="ana-reasons">
                      {f.reasons.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                  </div>
                </div>
              ))}

              {data.findings.length > 0 && (
                <p className="mut" style={{ fontSize: 11.5 }}>
                  To act on one: find it in Map, then disable or remove it there. Every change is snapshotted first.
                </p>
              )}
            </div>

            <div className="ana-grid">
              <div className="card">
                <h2>Battery</h2>
                <p className="mut" style={{ fontSize: 11.5 }}>Estimated use since the stats were last reset.</p>
                {battery.length === 0 && <p className="mut" style={{ fontSize: 12 }}>Battery stats could not be read.</p>}
                {battery.map((a) => (
                  <div key={a.packageName} className="ana-bar-row">
                    <span className="mono ana-bar-name" title={a.packageName}>{a.packageName}</span>
                    <span className="ana-bar"><span style={{ width: `${(a.batteryMah / maxBattery) * 100}%` }}></span></span>
                    <span className="mono ana-bar-val">{gb(a.batteryMah)}</span>
                    {a.system && <span className="ana-tag">system</span>}
                  </div>
                ))}
              </div>

              <div className="card">
                <h2>Screen time</h2>
                <p className="mut" style={{ fontSize: 11.5 }}>Time in the foreground, from usage stats.</p>
                {usage.length === 0 && <p className="mut" style={{ fontSize: 12 }}>Usage stats could not be read on this phone.</p>}
                {usage.map((a) => (
                  <div key={a.packageName} className="ana-bar-row">
                    <span className="mono ana-bar-name" title={a.packageName}>{a.packageName}</span>
                    <span className="ana-bar"><span style={{ width: `${(a.usageMs / maxUsage) * 100}%` }}></span></span>
                    <span className="mono ana-bar-val">{dur(a.usageMs)}</span>
                    {a.system && <span className="ana-tag">system</span>}
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <h2>Permissions held</h2>
              <p className="mut" style={{ fontSize: 11.5 }}>Who can do what. Counts include system apps.</p>
              <div className="ana-perms">
                {data.groups.length === 0 && <p className="mut" style={{ fontSize: 12 }}>No sensitive permissions were found in the dump.</p>}
                {data.groups.map((g) => (
                  <div key={g.group} className="ana-perm">
                    <span className="ana-perm-label">{g.label}</span>
                    <span className="ana-perm-count">{g.count}</span>
                    <span className="mut" style={{ fontSize: 11 }}>{g.systemCount} system</span>
                  </div>
                ))}
              </div>
            </div>

            {data.report.wakeLocks.length > 0 && (
              <div className="card">
                <h2>Holding the CPU awake</h2>
                {data.report.wakeLocks.map((w) => (
                  <div key={w.name} className="kv">
                    <span className="mono" style={{ fontSize: 11 }}>{w.name}</span>
                    <span className="mono">{dur(w.ms)}</span>
                  </div>
                ))}
              </div>
            )}

            {data.report.readErrors.length > 0 && (
              <p className="note caution" style={{ fontSize: 12 }}>
                Could not read: {data.report.readErrors.join(', ')}. Those cards are blank rather than guessed.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
