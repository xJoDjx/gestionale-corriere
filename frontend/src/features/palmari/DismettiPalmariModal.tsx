// Dismissione in blocco dei palmari (es. restituiti al fornitore):
// chiude le assegnazioni attive alla data di restituzione e porta i palmari a "Dismesso".
import { useMemo, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { Button, SearchBox } from '../../components/ds';
import { palmariApi } from '../../lib/api';
import type { Palmare } from '../../lib/api';

const oggi = () => new Date().toISOString().slice(0, 10);
const fmtData = (d?: string | null) => (d ? new Date(d).toLocaleDateString('it-IT') : '—');

export default function DismettiPalmariModal({ open, palmari, onClose, onDone }: {
  open: boolean; palmari: Palmare[]; onClose: () => void; onDone: () => void;
}) {
  const candidati = useMemo(() => palmari.filter((p) => p.stato !== 'DISMESSO').sort((a, b) => a.codice.localeCompare(b.codice)), [palmari]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(candidati.map((p) => p.id)));
  const [data, setData] = useState(oggi());
  const [cerca, setCerca] = useState('');
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState('');
  const [esito, setEsito] = useState<{ dismessi: number; assegnazioniChiuse: number; errori: number; esiti: { codice: string; esito: string; errore?: string }[] } | null>(null);

  const q = cerca.trim().toLowerCase();
  const visibili = candidati.filter((p) => {
    if (!q) return true;
    const att = p.assegnazioni?.find((a) => !a.dataFine);
    return [p.codice, p.imei, p.modello, (att as any)?.ragioneSociale].filter(Boolean).join(' ').toLowerCase().includes(q);
  });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const tuttiVisibili = visibili.length > 0 && visibili.every((p) => sel.has(p.id));
  const toggleTutti = () => setSel((s) => {
    const n = new Set(s);
    if (tuttiVisibili) visibili.forEach((p) => n.delete(p.id)); else visibili.forEach((p) => n.add(p.id));
    return n;
  });
  const conAss = candidati.filter((p) => sel.has(p.id) && p.assegnazioni?.some((a) => !a.dataFine)).length;

  const chiudi = () => { if (esito) onDone(); onClose(); };

  const conferma = async () => {
    if (!sel.size) { setErrore('Seleziona almeno un palmare'); return; }
    if (!window.confirm(`Dismettere ${sel.size} palmari con data di restituzione ${fmtData(data)}?\n\n${conAss} assegnazioni verranno chiuse a quella data.`)) return;
    setSaving(true); setErrore('');
    try {
      setEsito(await palmariApi.dismetti(Array.from(sel), data));
    } catch (e: any) {
      setErrore(e?.message ?? 'Operazione non riuscita');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={chiudi} width={760} title="Dismetti palmari in blocco"
      subtitle="Per i palmari restituiti: chiude l'assegnazione alla data di restituzione e li segna come dismessi">
      {esito ? (
        <div className="pim-wrap">
          <div className="pim-sum">
            <span><strong>{esito.dismessi}</strong> dismessi</span>
            <span><strong>{esito.assegnazioniChiuse}</strong> assegnazioni chiuse</span>
            {esito.errori > 0 && <span className="is-warn"><strong>{esito.errori}</strong> errori</span>}
          </div>
          {esito.errori > 0 && (
            <ul className="pim-help">
              {esito.esiti.filter((e) => e.esito === 'errore').map((e) => <li key={e.codice}><strong>{e.codice}</strong>: {e.errore}</li>)}
            </ul>
          )}
          <div className="pim-foot"><span style={{ flex: 1 }} /><Button variant="primary" onClick={chiudi}>Fatto</Button></div>
        </div>
      ) : (
        <div className="pim-wrap">
          <div className="pim-opts">
            <label className="ds-field"><span>Data di restituzione</span>
              <input className="ds-input" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </label>
            <SearchBox value={cerca} onChange={setCerca} placeholder="Cerca codice, IMEI, padroncino…" width={280} />
            <span className="pim-muted">{sel.size} selezionati di {candidati.length} · {conAss} con assegnazione da chiudere</span>
          </div>
          <div className="pim-tablewrap" style={{ maxHeight: '46vh' }}>
            <table className="ds-table pim-table" style={{ minWidth: 0 }}>
              <thead><tr>
                <th style={{ width: 34 }}><input type="checkbox" checked={tuttiVisibili} onChange={toggleTutti} aria-label="Seleziona tutti" /></th>
                <th style={{ width: 150 }}>Codice</th>
                <th style={{ width: 110 }}>Stato</th>
                <th>Assegnato a</th>
                <th style={{ width: 110 }}>Dal</th>
              </tr></thead>
              <tbody>
                {visibili.map((p) => {
                  const att: any = p.assegnazioni?.find((a) => !a.dataFine);
                  return (
                    <tr key={p.id} className={sel.has(p.id) ? '' : 'is-off'} onClick={() => toggle(p.id)} style={{ cursor: 'pointer' }}>
                      <td><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} onClick={(e) => e.stopPropagation()} aria-label={`Seleziona ${p.codice}`} /></td>
                      <td className="ds-mono">{p.codice}</td>
                      <td>{p.stato === 'ASSEGNATO' ? 'Assegnato' : p.stato === 'DISPONIBILE' ? 'Disponibile' : p.stato === 'GUASTO' ? 'Guasto' : p.stato === 'INTERNO' ? 'Uso interno' : p.stato}</td>
                      <td className="pim-ell">{att?.ragioneSociale ?? att?.padroncino?.ragioneSociale ?? <span className="pim-muted">—</span>}</td>
                      <td>{att ? fmtData(att.dataInizio) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="pim-muted">Le assegnazioni chiuse restano nello storico e nei conteggi fino alla data di restituzione. Se un'assegnazione inizia dopo quella data viene segnalata come errore e lasciata com'è.</div>
          {errore && <div className="pim-err">{errore}</div>}
          <div className="pim-foot">
            <span style={{ flex: 1 }} />
            <Button onClick={chiudi} disabled={saving}>Annulla</Button>
            <Button variant="danger" onClick={conferma} disabled={saving || !sel.size}>{saving ? 'Dismetto…' : `Dismetti ${sel.size} palmari`}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
