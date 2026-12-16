import { useEffect, useState } from 'react';
import { api, type DeviceMetrics, type PackageInfo } from '../ui/api';

export function Tune(props: {
  serial: string;
  connected: boolean;
  packages: PackageInfo[];
  metrics: DeviceMetrics | null;
  onAction: () => Promise<void>;
  onRefreshMetrics: () => Promise<void>;
}) {
  const { serial, connected, packages, metrics, onAction, onRefreshMetrics } = props;
  const off = !connected;
  const [speeds, setSpeeds] = useState<Record<string, string>>({ w: '0.5', t: '0.5', a: '1' });
  const [flash, setFlash] = useState<Record<string, boolean>>({});
  const [host, setHost] = useState('dns.adguard-dns.com');
  const [dnsMode, setDnsMode] = useState<'Off' | 'Automatic' | 'Hostname'>('Hostname');
  const [dnsNow, setDnsNow] = useState<string>('unknown');
  const [stopPkg, setStopPkg] = useState('');

  const flashIt = (k: string) => setFlash((f) => ({ ...f, [k]: true }));

  useEffect(() => {
    if (!serial || !connected) return;
    (async () => {
      try {
        const m = await api.getSetting(serial, 'global', 'private_dns_mode');
        const h = await api.getSetting(serial, 'global', 'private_dns_specifier');
        setDnsNow(m === 'hostname' ? h : m || 'off');
        if (h) setHost(h);
      } catch { /* ignore */ }
    })();
  }, [serial, connected]);

  const applyAnim = async () => {
    const map: Record<string, string> = { w: 'window_animation_scale', t: 'transition_animation_scale', a: 'animator_duration_scale' };
    for (const [k, name] of Object.entries(map)) await api.setSetting(serial, 'global', name, speeds[k]);
    flashIt('anim');
    await onAction();
  };
  const cleanRam = async () => { await api.killBackground(serial); flashIt('ram'); await onAction(); await onRefreshMetrics(); };
  const clearCache = async () => { await api.trimCaches(serial); flashIt('cache'); await onAction(); };
  const forceStop = async () => { if (stopPkg) { await api.forceStop(serial, stopPkg); flashIt('stop'); await onAction(); await onRefreshMetrics(); } };
  const applyDns = async () => {
    const mode = dnsMode === 'Off' ? 'off' : dnsMode === 'Automatic' ? 'auto' : 'hostname';
    await api.setSetting(serial, 'global', 'private_dns_mode', mode);
    if (dnsMode === 'Hostname') await api.setSetting(serial, 'global', 'private_dns_specifier', host);
    setDnsNow(dnsMode === 'Hostname' ? host : dnsMode);
    await onAction();
  };

  const anims: [string, string][] = [['w', 'Window'], ['t', 'Transition'], ['a', 'Animator']];
  const opts: [string, string][] = [['1', 'Default 1×'], ['0.5', 'Faster 0.5×'], ['0', 'Off 0×']];
  const ballTime = speeds.w === '0' ? '0.01s' : speeds.w === '0.5' ? '1s' : '2s';
  const userPkgs = packages.filter((p) => p.user).slice(0, 200);

  return (
    <div className="stage">
      <div className="scroll">
        <h1>Tune. Honestly.</h1>
        <div className="bento">
          <div className="card" style={{ gridColumn: 'span 4' }}>
            <h2>Motion</h2>
            <p className="mut">Changes how fast the phone feels, not how fast it is.</p>
            <div className="demo" aria-hidden="true"><span className="ball" style={{ animationDuration: ballTime }}></span></div>
            {anims.map(([k, label]) => (
              <div key={k} className="wrap">
                <span style={{ width: 90, fontWeight: 700 }}>{label}</span>
                {opts.map(([v, l]) => (
                  <button key={v} className={chip(speeds[k] === v)} onClick={() => { setSpeeds({ ...speeds, [k]: v }); setFlash({}); }}>{l}</button>
                ))}
              </div>
            ))}
            <div className="wrap">
              <button className="btn pri" onClick={applyAnim} disabled={off}>Apply</button>
              {flash.anim && <span className="k-safe">Applied. Choose 1× to undo.</span>}
            </div>
          </div>

          <div className="card" style={{ gridColumn: 'span 2' }}>
            <h2>Memory</h2>
            {metrics?.ram ? (
              <>
                <span>
                  <span className="big">{metrics.ram.usedGb}</span>{' '}
                  <span className="mut">/ {metrics.ram.totalGb} GB</span>
                </span>
                <span className="mut" style={{ fontSize: 12 }}>{metrics.ram.usedPct}% in use, read from the phone</span>
              </>
            ) : (
              <>
                <span><span className="big">—</span> <span className="mut">/ — GB</span></span>
                <span className="mut" style={{ fontSize: 12 }}>{connected ? 'Memory could not be read from this phone.' : 'No phone connected.'}</span>
              </>
            )}
            <p className="mut">Freed RAM is temporary. Android reopens many processes.</p>
            <button className="btn" onClick={cleanRam} disabled={off} style={{ marginTop: 'auto' }}>Clean RAM</button>
            {flash.ram && <span className="k-safe">Background processes closed.</span>}
          </div>

          <div className="card" style={{ gridColumn: 'span 3' }}>
            <h2>Private DNS</h2>
            <p className="mut">Whole phone, no root. Now: <span className="mono">{off ? 'unknown' : dnsNow}</span></p>
            <div className="wrap">
              {(['Off', 'Automatic', 'Hostname'] as const).map((m) => (
                <button key={m} className={chip(dnsMode === m)} onClick={() => setDnsMode(m)}>{m}</button>
              ))}
            </div>
            <input className="in mono" aria-label="DNS hostname" value={host} onChange={(e) => setHost(e.target.value)} disabled={dnsMode !== 'Hostname'} />
            <div className="wrap">
              <button className="chip" onClick={() => { setHost('dns.adguard-dns.com'); setDnsMode('Hostname'); }}>AdGuard</button>
              <button className="chip" onClick={() => { setHost('dns.quad9.net'); setDnsMode('Hostname'); }}>Quad9</button>
              <button className="btn pri" style={{ marginLeft: 'auto' }} onClick={applyDns} disabled={off}>Apply</button>
            </div>
            <p className="mut" style={{ fontSize: 12 }}>A hosts-file ad blocker needs root or a VPN. This app has neither.</p>
          </div>

          <div className="card" style={{ gridColumn: 'span 3' }}>
            <h2>Space and processes</h2>
            <p className="mut">Clearing caches frees space for now. Apps rebuild them. No data is lost.</p>
            <button className="btn" onClick={clearCache} disabled={off}>Clear caches</button>
            {flash.cache && <span className="k-safe">Caches cleared.</span>}
            <label className="mut" htmlFor="fs">Stop a running app</label>
            <select className="in" id="fs" value={stopPkg} onChange={(e) => setStopPkg(e.target.value)}>
              <option value="">Select an app…</option>
              {userPkgs.map((p) => <option key={p.id} value={p.packageName}>{p.name} ({p.packageName})</option>)}
            </select>
            <button className="btn" onClick={forceStop} disabled={off || !stopPkg}>Force stop</button>
            {flash.stop && <span className="k-safe">Stopped. It can start again later.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function chip(on: boolean): string { return on ? 'chip on' : 'chip'; }
