import { useCallback, useEffect, useState } from 'react';
import { api, type BackupRecord } from '../ui/api';
import { summarizeBackup } from '@shared/backupSummary';

export function Rewind(props: { serial: string; connected: boolean; onRestore: () => Promise<void> }) {
  const { serial, connected, onRestore } = props;
  const off = !connected;
  const [snaps, setSnaps] = useState<BackupRecord[]>([]);
  const [flashRestore, setFlashRestore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try { setSnaps(await api.backupList()); } catch (e) { setMsg(String(e)); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const snapshotNow = async () => {
    setBusy('new');
    try { await api.backupCreate(serial); await reload(); setMsg('Snapshot saved.'); }
    catch (e) { setMsg(String(e)); }
    finally { setBusy(null); }
  };

  const restore = async (id: string) => {
    setBusy(id);
    try {
      const res = await api.backupRestore(serial, id);
      setMsg(res.ok ? 'Restored. Those apps are enabled again.' : `Restore failed: ${res.error}`);
      if (res.ok) { setFlashRestore(true); await onRestore(); }
    } catch (e) { setMsg(String(e)); }
    finally { setBusy(null); }
  };

  const when = (ts: string) => {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return ts;
    return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="stage">
      <div className="scroll" style={{ alignItems: 'center' }}>
        <div style={{ width: '100%', maxWidth: 780, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="wrap" style={{ justifyContent: 'space-between' }}>
            <div><h1>Rewind</h1><p className="mut">Every change saves a snapshot first. Pick one to turn its apps back on.</p></div>
            <button className="btn pri" onClick={snapshotNow} disabled={off || busy !== null}>{busy === 'new' ? 'Saving…' : 'Snapshot now'}</button>
          </div>

          {flashRestore && <p className="note safe">Restored. Those apps are enabled again.</p>}
          {msg && <p className="note">{msg}</p>}

          {snaps.map((b) => (
            <div className="row" key={b.id} style={{ alignItems: 'stretch', gap: 18 }}>
              <div style={{ width: 14, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <span style={{ width: 14, height: 14, borderRadius: 7, background: 'var(--acc)', marginTop: 28, flex: 'none' }}></span>
                <span style={{ width: 2, flex: 1, background: 'var(--line)' }}></span>
              </div>
              <div className="card" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <h2>{when(b.timestamp)}</h2>
                  <p>{summarizeBackup(b).line}</p>
                  <p className="mono mut">{b.id} · {b.deviceSerial}</p>
                </div>
                <button className="btn" onClick={() => restore(b.id)} disabled={off || busy !== null}>{busy === b.id ? 'Restoring…' : 'Restore'}</button>
              </div>
            </div>
          ))}

          {snaps.length === 0 && (
            <div className="card" style={{ alignItems: 'center', padding: 56 }}>
              <h2>Nothing to rewind yet</h2>
              <p className="mut">The first snapshot is saved before your first change.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
