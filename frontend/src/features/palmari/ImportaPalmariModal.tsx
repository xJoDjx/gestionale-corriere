// Import massivo palmari dalla lista del fornitore (Excel):
// ASSET · COMPONENTE · IMEI - S/N · FORNITO IL · PDA · Autista
// 1) scegli il file → 2) anteprima con azione per riga (correggibile) → 3) conferma → esito.
import { useMemo, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { Button, Icon } from '../../components/ds';
import { palmariApi } from '../../lib/api';
import type { ImportPalmariAnteprima, ImportPalmariRiga, ImportPalmariEsito } from '../../lib/api';

type Riga = ImportPalmariRiga & { includi: boolean; dataInizio: string };

const oggi = () => new Date().toISOString().slice(0, 10);
const fmtData = (d?: string | null) => (d ? new Date(d).toLocaleDateString('it-IT', { timeZone: 'UTC' }) : '—');

function azione(r: Riga): { label: string; tone: 'new' | 'move' | 'ok' | 'warn' | 'skip' } {
  if (!r.includi) return { label: 'Esclusa', tone: 'skip' };
  const att = r.palmare?.assegnatoA;
  if (!r.palmare) return r.padroncinoId ? { label: 'Nuovo + assegna', tone: 'new' } : { label: 'Nuovo, non assegnato', tone: 'warn' };
  if (r.palmare.stato === 'DISMESSO') return r.padroncinoId ? { label: 'Riattiva + assegna', tone: 'new' } : { label: 'Dismesso, resta così', tone: 'ok' };
  if (!r.padroncinoId) return { label: 'Già presente', tone: 'ok' };
  if (att?.id === r.padroncinoId) return { label: 'Già assegnato qui', tone: 'ok' };
  return att ? { label: 'Cambia assegnazione', tone: 'move' } : { label: 'Assegna', tone: 'new' };
}

export default function ImportaPalmariModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<'file' | 'anteprima' | 'esito'>('file');
  const [loading, setLoading] = useState(false);
  const [errore, setErrore] = useState('');
  const [nomeFile, setNomeFile] = useState('');
  const [dati, setDati] = useState<ImportPalmariAnteprima | null>(null);
  const [righe, setRighe] = useState<Riga[]>([]);
  const [dataComune, setDataComune] = useState(oggi());
  const [usaFornito, setUsaFornito] = useState(false);
  const [tariffa, setTariffa] = useState('');
  const [esito, setEsito] = useState<ImportPalmariEsito | null>(null);

  const reset = () => {
    setFase('file'); setErrore(''); setNomeFile(''); setDati(null); setRighe([]); setEsito(null);
    setDataComune(oggi()); setUsaFornito(false); setTariffa('');
    if (inputRef.current) inputRef.current.value = '';
  };
  const chiudi = () => { if (fase === 'esito') onDone(); reset(); onClose(); };

  const leggi = async (f?: File | null) => {
    if (!f) return;
    setLoading(true); setErrore(''); setNomeFile(f.name);
    try {
      const d = await palmariApi.importAnteprima(f);
      if (!d.righe.length) { setErrore('Nel file non ho trovato righe con la colonna ASSET.'); return; }
      setDati(d);
      setRighe(d.righe.map((r) => ({ ...r, includi: true, dataInizio: '' })));
      setTariffa(d.tariffaSuggerita != null ? String(d.tariffaSuggerita).replace('.', ',') : '');
      setFase('anteprima');
    } catch (e: any) {
      setErrore(e?.message ?? 'Lettura non riuscita');
    } finally {
      setLoading(false);
    }
  };

  const set = (i: number, patch: Partial<Riga>) => setRighe((p) => p.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const conteggi = useMemo(() => {
    const c = { nuovi: 0, assegna: 0, cambia: 0, invariati: 0, senzaPad: 0 };
    for (const r of righe) {
      if (!r.includi) continue;
      const a = azione(r);
      if (!r.palmare) c.nuovi++;
      if (a.label === 'Cambia assegnazione') c.cambia++;
      else if (a.label === 'Assegna' || a.label === 'Nuovo + assegna') c.assegna++;
      else if (a.tone === 'ok') c.invariati++;
      if (!r.padroncinoId && r.pda) c.senzaPad++;
    }
    return c;
  }, [righe]);

  const conferma = async () => {
    const sel = righe.filter((r) => r.includi);
    if (!sel.length) { setErrore('Nessuna riga selezionata'); return; }
    const t = tariffa.trim() ? Number(tariffa.replace(',', '.')) : null;
    if (tariffa.trim() && !Number.isFinite(t)) { setErrore('Tariffa non valida, per esempio 1,99'); return; }
    setLoading(true); setErrore('');
    try {
      const res = await palmariApi.importConferma({
        tariffaMensile: t,
        righe: sel.map((r) => ({
          asset: r.asset, modello: r.modello, imei: r.imei, autista: r.autista, padroncinoId: r.padroncinoId,
          dataInizio: r.dataInizio || (usaFornito && r.fornitoIl ? r.fornitoIl : dataComune),
        })),
      });
      setEsito(res); setFase('esito');
    } catch (e: any) {
      setErrore(e?.message ?? 'Import non riuscito');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={chiudi} width={fase === 'anteprima' ? 1280 : 620}
      title="Importa palmari da Excel"
      subtitle={fase === 'anteprima' ? `${nomeFile} · ${righe.length} righe` : 'Lista del fornitore: ASSET, COMPONENTE, IMEI, FORNITO IL, PDA, Autista'}>
      {fase === 'file' && (
        <div className="pim-wrap">
          <div className="pim-drop" role="button" tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); leggi(e.dataTransfer.files?.[0]); }}>
            <Icon name="upload" size={20} />
            <span>{loading ? 'Leggo il file…' : <>Trascina qui il file Excel o <strong>clic per sceglierlo</strong></>}</span>
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => leggi(e.target.files?.[0])} />
          </div>
          <ul className="pim-help">
            <li>Prima di salvare vedi un'anteprima: niente viene modificato finché non confermi.</li>
            <li>I palmari già presenti vengono riconosciuti dall'ASSET (anche se salvati come ITCS_…) o dall'IMEI: non vengono duplicati.</li>
            <li>Il PDA viene abbinato al padroncino per nome; se non lo trovo, lo scegli tu dal menu.</li>
          </ul>
          {errore && <div className="pim-err">{errore}</div>}
        </div>
      )}

      {fase === 'anteprima' && dati && (
        <div className="pim-wrap">
          <div className="pim-sum">
            <span><strong>{conteggi.nuovi}</strong> nuovi</span>
            <span><strong>{conteggi.assegna}</strong> da assegnare</span>
            <span className={conteggi.cambia ? 'is-move' : ''}><strong>{conteggi.cambia}</strong> cambi di assegnazione</span>
            <span><strong>{conteggi.invariati}</strong> già a posto</span>
            {conteggi.senzaPad > 0 && <span className="is-warn"><strong>{conteggi.senzaPad}</strong> PDA da scegliere</span>}
          </div>
          <div className="pim-opts">
            <label className="ds-field"><span>Data inizio assegnazione</span>
              <input className="ds-input" type="date" value={dataComune} onChange={(e) => setDataComune(e.target.value)} disabled={usaFornito} />
            </label>
            <label className="pim-check"><input type="checkbox" checked={usaFornito} onChange={(e) => setUsaFornito(e.target.checked)} /> Usa la data "FORNITO IL" di ogni riga</label>
            <label className="ds-field"><span>Tariffa al giorno dei nuovi (€)</span>
              <input className="ds-input" value={tariffa} onChange={(e) => setTariffa(e.target.value)} placeholder="1,99" style={{ width: 110 }} />
            </label>
          </div>
          <div className="pim-tablewrap">
            <table className="ds-table pim-table">
              <thead><tr>
                <th style={{ width: 34 }}><input type="checkbox" checked={righe.every((r) => r.includi)} onChange={(e) => setRighe((p) => p.map((r) => ({ ...r, includi: e.target.checked })))} aria-label="Seleziona tutte" /></th>
                <th style={{ width: 76 }}>Asset</th>
                <th style={{ width: 140 }}>IMEI</th>
                <th style={{ width: 108 }}>Modello</th>
                <th style={{ width: 88 }}>Fornito il</th>
                <th style={{ width: 110 }}>PDA (file)</th>
                <th style={{ width: 200 }}>Padroncino</th>
                <th>Oggi nel gestionale</th>
                <th style={{ width: 60 }}>Autista</th>
                <th style={{ width: 170 }}>Azione</th>
              </tr></thead>
              <tbody>
                {righe.map((r, i) => {
                  const a = azione(r);
                  return (
                    <tr key={r.riga} className={r.includi ? '' : 'is-off'}>
                      <td><input type="checkbox" checked={r.includi} onChange={(e) => set(i, { includi: e.target.checked })} aria-label={`Includi ${r.asset}`} /></td>
                      <td className="ds-mono">{r.asset}</td>
                      <td className="ds-mono pim-ell" title={r.imei ?? ''}>{r.imei ?? '—'}</td>
                      <td className="pim-ell" title={r.componente ?? ''}>{r.modello ?? '—'}</td>
                      <td>{fmtData(r.fornitoIl)}</td>
                      <td className="pim-ell" title={r.pda ?? ''}>{r.pda ?? '—'}</td>
                      <td>
                        <select className={`ds-input pim-sel${r.pda && !r.padroncinoId ? ' is-miss' : ''}`} value={r.padroncinoId ?? ''}
                          onChange={(e) => set(i, { padroncinoId: e.target.value || null })}>
                          <option value="">{r.pda ? 'Scegli padroncino…' : 'Nessuna assegnazione'}</option>
                          {dati.padroncini.map((p) => <option key={p.id} value={p.id}>{p.ragioneSociale}</option>)}
                        </select>
                      </td>
                      <td className="pim-ell">
                        {!r.palmare ? <span className="pim-muted">Non presente</span>
                          : <span title={`${r.palmare.codice}${r.palmare.assegnatoA ? ` · ${r.palmare.assegnatoA.ragioneSociale} dal ${fmtData(r.palmare.assegnatoA.dataInizio)}` : ' · non assegnato'}`}>
                              {r.palmare.assegnatoA ? <>{r.palmare.assegnatoA.ragioneSociale} <span className="pim-muted">dal {fmtData(r.palmare.assegnatoA.dataInizio)}</span></> : <span className="pim-muted">{r.palmare.stato === 'DISMESSO' ? 'Dismesso' : 'Presente, non assegnato'}</span>}
                            </span>}
                      </td>
                      <td className="ds-mono">{r.autista ?? ''}</td>
                      <td><span className={`pim-az is-${a.tone}`}>{a.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {errore && <div className="pim-err">{errore}</div>}
          <div className="pim-foot">
            <Button onClick={reset} disabled={loading}>Scegli un altro file</Button>
            <span style={{ flex: 1 }} />
            <span className="pim-muted">Chi cambia padroncino: l'assegnazione precedente si chiude alla data di inizio della nuova.</span>
            <Button variant="primary" icon="check" onClick={conferma} disabled={loading}>{loading ? 'Importo…' : `Importa ${righe.filter((r) => r.includi).length} palmari`}</Button>
          </div>
        </div>
      )}

      {fase === 'esito' && esito && (
        <div className="pim-wrap">
          <div className="pim-sum">
            <span><strong>{esito.creati}</strong> creati</span>
            <span><strong>{esito.assegnati}</strong> assegnati</span>
            <span><strong>{esito.aggiornati}</strong> con dati completati</span>
            <span><strong>{esito.invariati}</strong> invariati</span>
            {esito.errori > 0 && <span className="is-warn"><strong>{esito.errori}</strong> errori</span>}
          </div>
          {esito.errori > 0 && (
            <ul className="pim-help">
              {esito.esiti.filter((e) => e.esito === 'errore').map((e) => <li key={e.asset}><strong>{e.asset}</strong>: {e.errore}</li>)}
            </ul>
          )}
          <div className="pim-foot"><span style={{ flex: 1 }} /><Button variant="primary" onClick={chiudi}>Fatto</Button></div>
        </div>
      )}
    </Modal>
  );
}
