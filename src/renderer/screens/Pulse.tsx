import type { DeviceInfo, PackageInfo, DeviceMetrics } from '../ui/api';

const clampPct = (n: number | null | undefined) => (n == null ? 0 : Math.max(0, Math.min(100, Math.round(n))));

export function Pulse(props: {
  connected: boolean;
  info: DeviceInfo | null;
  packages: PackageInfo[];
  metrics: DeviceMetrics | null;
  mock: boolean;
  onPlan: (mode: 'remove') => void;
  onMap: () => void;
}) {
  const { connected, info, packages, metrics, mock, onPlan, onMap } = props;

  const removable = packages.filter((p) => p.risk === 'safe' && !p.disabled);
  const n = removable.length;
  const names = removable.slice(0, 3).map((p) => p.name);
  const more = n > 3 ? ` and ${n - 3} more` : '';
  const sub = n > 0 ? `${names.join(', ')}${more}. A snapshot is saved first, so you can rewind.` : 'Nothing obviously safe to remove right now.';

  const ram = metrics?.ram ?? null;
  const storage = metrics?.storage ?? null;
  const battery = metrics?.battery ?? null;
  const ramPct = ram ? clampPct(ram.usedPct) : 0;
  const storagePct = storage ? clampPct(storage.usedPct) : 0;
  const batteryPct = battery ? clampPct(battery.levelPct) : 0;
  const tempC = battery?.temperatureC ?? null;
  // Temperature has no natural 0-100 scale; show it against a 50 °C arc for shape only.
  const tempArc = tempC == null ? 0 : clampPct((tempC / 50) * 100);

  const ring = (pct: number, label: string, color: string, display: string, note?: string, key?: string) => (
    <div className="card" key={key ?? label}>
      <span className="row" style={{ gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: 5, background: color }}></span>{label}
      </span>
      <span><span className="big">{display}</span></span>
      {note && <span className="mut" style={{ fontSize: 11 }}>{note}</span>}
    </div>
  );

  return (
    <div className="stage">
      <div className="scroll">
        <div style={{ flex: '1 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, padding: '0 4% 0 3%' }}>
          <div style={{ maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 22 }}>
            <h1 style={{ fontSize: 52 }}>
              {connected
                ? n > 0 ? `${n} app${n === 1 ? '' : 's'} on this phone can safely go.` : 'This phone looks lean.'
                : 'Connect a phone to begin.'}
            </h1>
            <p className="mut" style={{ fontSize: 16 }}>{connected ? sub : 'Plug in over USB and allow debugging. You can still explore the map.'}</p>
            {connected && mock && <span className="mut" style={{ fontSize: 12 }}>Showing mock data · no phone attached to the ADB layer.</span>}
            <div className="wrap">
              <button className="btn pri" onClick={() => onPlan('remove')} disabled={!connected || n === 0}>Plan their removal</button>
              <button className="btn" onClick={onMap}>Explore the map</button>
            </div>
          </div>

          <div style={{ position: 'relative', width: 360, height: 360, flex: 'none' }}>
            <svg viewBox="0 0 200 200" width="360" height="360" role="img" aria-label="Device summary" style={{ transform: 'rotate(-90deg)', fill: 'none', strokeWidth: 7, strokeLinecap: 'round' }}>
              <g style={{ stroke: 'var(--line)' }}>
                <circle cx="100" cy="100" r="94"></circle><circle cx="100" cy="100" r="82"></circle>
                <circle cx="100" cy="100" r="70"></circle><circle cx="100" cy="100" r="58"></circle>
              </g>
              <circle cx="100" cy="100" r="94" pathLength="100" strokeDasharray={`${ramPct} 100`} style={{ stroke: 'var(--acc)' }}></circle>
              <circle cx="100" cy="100" r="82" pathLength="100" strokeDasharray={`${storagePct} 100`} style={{ stroke: 'var(--safe)' }}></circle>
              <circle cx="100" cy="100" r="70" pathLength="100" strokeDasharray={`${batteryPct} 100`} style={{ stroke: 'var(--caution)' }}></circle>
              <circle cx="100" cy="100" r="58" pathLength="100" strokeDasharray={`${tempArc} 100`} style={{ stroke: 'var(--expert)' }}></circle>
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
              <h2>{info?.model ?? 'No phone'}</h2>
              <span className="mut" style={{ fontSize: 12 }}>{info?.androidVersion ? `Android ${info.androidVersion}` : 'Android —'}</span>
              <span className="mut" style={{ fontSize: 12 }}>{info?.oneui ? `One UI ${info.oneui}` : 'One UI —'}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16 }}>
          {ring(ramPct, 'RAM · outer', 'var(--acc)', ram ? `${ramPct}%` : '—', ram ? `${ram.usedGb} / ${ram.totalGb} GB` : 'unavailable')}
          {ring(storagePct, 'Storage', 'var(--safe)', storage ? `${storagePct}%` : '—', storage ? `${storage.usedGb} / ${storage.totalGb} GB` : 'unavailable')}
          {ring(batteryPct, 'Battery', 'var(--caution)', battery ? `${batteryPct}%` : '—', battery ? (battery.charging ? 'charging' : 'on battery') : 'unavailable')}
          {ring(tempArc, 'Temp · inner', 'var(--expert)', tempC == null ? '—' : `${tempC.toFixed(1)} °C`, tempC == null ? 'unavailable' : 'battery temperature')}
        </div>
      </div>
    </div>
  );
}
