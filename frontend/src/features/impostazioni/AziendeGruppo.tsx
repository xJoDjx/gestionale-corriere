import { useEffect, useState } from 'react';
import { aziendeApi } from '../../lib/api';
import type { AziendaGruppo } from '../../lib/api';
import { Card, Button, IconButton, Empty, Th, useSort } from '../../components/ds';
import Modal from '../../components/ui/Modal';

/** Aziende del gruppo: proprietarie dei mezzi o firmatarie dei contratti di noleggio. */
export default function AziendeGruppo() {
  const [aziende, setAziende] = useState<AziendaGruppo[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AziendaGruppo | 'nuova' | null>(null);
  const [rs, setRs] = useState('');
  const [piva, setPiva] = useState('');
  const [errore, setErrore] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => { setLoading(true); aziendeApi.list().then(setAziende).catch(() => setAziende([])).finally(() => setLoading(false)); };
  useEffect(load, []);

  const { sorted, sort, toggle } = useSort<AziendaGruppo, 'r' | 'p' | 'n'>(aziende, (a, k) =>
    k === 'p' ? (a.partitaIva ?? '') : k === 'n' ? (a._count?.mezzi ?? 0) : a.ragioneSociale, { key: 'r', dir: 'asc' });

  const apri = (a: AziendaGruppo | 'nuova') => {
    setEditing(a); setErrore('');
    setRs(a === 'nuova' ? '' : a.ragioneSociale);
    setPiva(a === 'nuova' ? '' : (a.partitaIva ?? ''));
  };
  const salva = async () => {
    if (!rs.trim()) { setErrore('La ragione sociale è obbligatoria'); return; }
    setSaving(true); setErrore('');
    try {
      const data = { ragioneSociale: rs.trim().toUpperCase(), partitaIva: piva.trim() };
      if (editing === 'nuova') await aziendeApi.create(data);
      else if (editing) await aziendeApi.update(editing.id, data);
      setEditing(null); load();
    } catch (e: any) { setErrore(e?.message ?? 'Salvataggio non riuscito'); }
    finally { setSaving(false); }
  };
  const elimina = async (a: AziendaGruppo) => {
    if ((a._count?.mezzi ?? 0) > 0) { alert(`${a.ragioneSociale} ha ${a._count?.mezzi} mezzi collegati: spostali prima su un'altra azienda.`); return; }
    if (!confirm(`Eliminare ${a.ragioneSociale}?`)) return;
    try { await aziendeApi.remove(a.id); load(); } catch (e: any) { alert(e?.message ?? 'Eliminazione non riuscita'); }
  };

  return (
    <Card>
      <div className="imp2-tools">
        <div style={{ fontSize: 13, color: '#52525B' }}>Le aziende che possiedono i mezzi o firmano i contratti di noleggio. Si scelgono nella scheda di ogni mezzo.</div>
        <div className="imp2-right"><Button variant="primary" icon="plus" onClick={() => apri('nuova')}>Nuova azienda</Button></div>
      </div>
      {loading ? <Empty>Caricamento…</Empty> : (
        <div className="ds-tablewrap">
          <table className="ds-table imp2-table">
            <colgroup><col /><col style={{ width: 170 }} /><col style={{ width: 120 }} /><col style={{ width: 84 }} /></colgroup>
            <thead><tr>
              <Th k="r" sort={sort} onSort={toggle}>Ragione sociale</Th>
              <Th k="p" sort={sort} onSort={toggle}>Partita IVA</Th>
              <Th k="n" sort={sort} onSort={toggle} right>Mezzi</Th>
              <th />
            </tr></thead>
            <tbody>
              {sorted.length === 0 ? <tr><td colSpan={4}><Empty>Nessuna azienda</Empty></td></tr> : sorted.map(a => (
                <tr key={a.id}>
                  <td style={{ fontWeight: 600 }}>{a.ragioneSociale}</td>
                  <td className="imp2-mono">{a.partitaIva || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{a._count?.mezzi ?? 0}</td>
                  <td><span className="imp2-acts">
                    <IconButton icon="edit" label="Modifica azienda" onClick={() => apri(a)} />
                    <IconButton icon="trash" danger label="Elimina azienda" onClick={() => elimina(a)} />
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={editing != null} onClose={() => setEditing(null)} width={460} title={editing === 'nuova' ? 'Nuova azienda del gruppo' : 'Modifica azienda'}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="ds-field"><span>Ragione sociale</span>
            <input className="ds-input" value={rs} onChange={e => setRs(e.target.value)} autoFocus /></label>
          <label className="ds-field"><span>Partita IVA</span>
            <input className="ds-input" value={piva} onChange={e => setPiva(e.target.value.replace(/\s/g, ''))} /></label>
          {errore && <div style={{ fontSize: 13, color: '#B91C1C' }}>{errore}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setEditing(null)} disabled={saving}>Annulla</Button>
            <Button variant="primary" onClick={salva} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva'}</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
