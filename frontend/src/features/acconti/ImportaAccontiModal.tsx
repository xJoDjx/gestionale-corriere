// Import acconti da Excel (prima nota prelievi): Data · Descrizione ("PRELIEVO 5018") · Entrate · Uscite · Note.
// 1) scegli il file → 2) anteprima modificabile con autista e PDA alla data → 3) conferma.
import { useMemo, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { Button, Icon } from '../../components/ds';
import { accontiApi } from '../../lib/api';
import type { AccontoImportRiga } from '../../lib/api';

type Riga = AccontoImportRiga & { includi: boolean; importoStr: string; descrizione: string; verificando?: boolean };

const fmtEur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const meseLabel = (m: string) => { const [y, mm] = m.split('-'); return `${MESI[Number(mm) - 1] ?? mm} ${y}`; };
const numero = (s: string) => { const n = Number(String(s).replace(/\s|€/g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

function stato(r: Riga): { label: string; tone: 'ok' | 'warn' | 'ko' | 'skip' } {
  if (r.tipoRiga === 'ENTRATA') return { label: 'Entrata, non è un acconto', tone: 'skip' };
  if (!r.includi) return { label: r.giaPresente ? 'Già importato' : 'Esclusa', tone: 'skip' };
  if (!r.codice) return { label: 'Manca il codice', tone: 'ko' };
  if (!r.found) return { label: 'Codice non trovato', tone: 'ko' };
  if (!r.data) return { label: 'Manca la data', tone: 'ko' };
  if (!(numero(r.importoStr) > 0)) return { label: 'Importo non valido', tone: 'ko' };
  if (!r.padroncino) return { label: 'OK · senza PDA alla data', tone: 'warn' };
  return { label: 'OK', tone: 'ok' };
}

export default function ImportaAccontiModal({ open, meseCorrente, onClose, onDone }: {
  open: boolean; meseCorrente: string; onClose: () => void; onDone: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<'file' | 'anteprima' | 'esito'>('file');
  const [loading, setLoading] = useState(false);
  const [errore, setErrore] = useState('');
  const [nomeFile, setNomeFile] = useState('');
  const [righe, setRighe] = useState<Riga[]>([]);
  const [mese, setMese] = useState(meseCorrente);
  const [esito, setEsito] = useState<{ creati: number; errori: number; esiti: { codice: string; importo: number; esito: string; errore?: string }[] } | null>(null);

  const reset = () => { setFase('file'); setErrore(''); setNomeFile(''); setRighe([]); setEsito(null); if (inputRef.current) inputRef.current.value = ''; };
  const chiudi = () => { if (fase === 'esito') onDone(); reset(); onClose(); };

  const leggi = async (f?: File | null) => {
    if (!f) return;
    setLoading(true); setErrore(''); setNomeFile(f.name);
    try {
      const d = await accontiApi.importAnteprima(f);
      if (!d.righe.length) { setErrore('Nel file non ho trovato righe da importare.'); return; }
      setRighe(d.righe.map((r) => ({
        ...r,
        includi: r.tipoRiga === 'PRELIEVO' && !r.giaPresente,
        importoStr: r.importo != null ? String(r.importo).replace('.', ',') : '',
        descrizione: r.note ?? '',
      })));
      if (d.meseProposto) setMese(d.meseProposto);
      setFase('anteprima');
    } catch (e: any) {
      setErrore(e?.message ?? 'Lettura non riuscita');
    } finally {
      setLoading(false);
    }
  };

  const set = (i: number, patch: Partial<Riga>) => setRighe((p) => p.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  // Dopo una modifica di codice o data: ricalcola autista e PDA alla data
  const verifica = async (i: number, codice: string, data: string | null) => {
    set(i, { verificando: true });
    try {
      const res = await accontiApi.risolvi(codice, data ?? undefined);
      set(i, { found: res.found, codice: res.codice || codice.toUpperCase(), autista: res.autista, padroncino: res.padroncino, verificando: false });
    } catch {
      set(i, { verificando: false });
    }
  };

  const valide = righe.filter((r) => r.includi && r.tipoRiga === 'PRELIEVO' && stato(r).tone !== 'ko');
  const conErrori = righe.filter((r) => r.includi && r.tipoRiga === 'PRELIEVO' && stato(r).tone === 'ko').length;
  const totale = valide.reduce((a, r) => a + numero(r.importoStr), 0);
  const perPda = useMemo(() => {
    const m = new Map<string, { n: number; tot: number }>();
    for (const r of valide) {
      const k = r.padroncino?.ragioneSociale ?? 'Senza PDA';
      const v = m.get(k) ?? { n: 0, tot: 0 };
      v.n++; v.tot += numero(r.importoStr); m.set(k, v);
    }
    return Array.from(m.entries()).sort((a, b) => b[1].tot - a[1].tot);
  }, [valide]);

  const conferma = async () => {
    if (!/^\d{4}-\d{2}$/.test(mese)) { setErrore('Scegli il mese di competenza'); return; }
    if (conErrori) { setErrore(`${conErrori} righe incluse hanno un problema: correggile o togli la spunta.`); return; }
    if (!valide.length) { setErrore('Nessuna riga da importare'); return; }
    setLoading(true); setErrore('');
    try {
      const res = await accontiApi.importConferma({
        mese,
        righe: valide.map((r) => ({ data: r.data!, codice: r.codice, importo: numero(r.importoStr), descrizione: r.descrizione.trim() || undefined })),
      });
      setEsito(res); setFase('esito');
    } catch (e: any) {
      setErrore(e?.message ?? 'Import non riuscito');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={chiudi} width={fase === 'anteprima' ? 1240 : 620} title="Importa acconti da Excel"
      subtitle={fase === 'anteprima' ? `${nomeFile} · ${righe.length} righe` : 'Colonne: Data, Descrizione (es. PRELIEVO 5018), Entrate, Uscite, Note'}>
      {fase === 'file' && (
        <div className="aim-wrap">
          <div className="aim-drop" role="button" tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); leggi(e.dataTransfer.files?.[0]); }}>
            <Icon name="upload" size={20} />
            <span>{loading ? 'Leggo il file…' : <>Trascina qui il file Excel o <strong>clic per sceglierlo</strong></>}</span>
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => leggi(e.target.files?.[0])} />
          </div>
          <ul className="aim-help">
            <li>Prima di salvare vedi un'anteprima modificabile: niente viene registrato finché non confermi.</li>
            <li>Il codice autista è il numero nella descrizione ("PRELIEVO 5018", anche con errori di battitura); l'importo è la colonna Uscite; la colonna Note diventa la descrizione.</li>
            <li>Il PDA è quello a cui era assegnato il codice nella data del prelievo. Le entrate (es. reintegro fondo cassa) non sono acconti e restano escluse.</li>
          </ul>
          {errore && <div className="aim-err">{errore}</div>}
        </div>
      )}

      {fase === 'anteprima' && (
        <div className="aim-wrap">
          <div className="aim-top">
            <label className="ds-field"><span>Mese di competenza</span>
              <input className="ds-input" type="month" value={mese} onChange={(e) => setMese(e.target.value)} />
            </label>
            <div className="aim-sum">
              <span><strong>{valide.length}</strong> acconti · <strong>{fmtEur(totale)}</strong></span>
              {conErrori > 0 && <span className="is-ko"><strong>{conErrori}</strong> da correggere</span>}
              {righe.some((r) => r.giaPresente) && <span className="is-warn"><strong>{righe.filter((r) => r.giaPresente).length}</strong> già importati (esclusi)</span>}
            </div>
          </div>
          {perPda.length > 0 && (
            <div className="aim-pda">
              {perPda.map(([nome, v]) => <span key={nome} className={nome === 'Senza PDA' ? 'is-warn' : ''}>{nome}: <strong>{fmtEur(v.tot)}</strong> <em>({v.n})</em></span>)}
            </div>
          )}
          <div className="aim-tablewrap">
            <table className="ds-table aim-table">
              <thead><tr>
                <th style={{ width: 34 }}><input type="checkbox" aria-label="Seleziona tutte"
                  checked={righe.filter((r) => r.tipoRiga === 'PRELIEVO').every((r) => r.includi)}
                  onChange={(e) => setRighe((p) => p.map((r) => (r.tipoRiga === 'PRELIEVO' ? { ...r, includi: e.target.checked } : r)))} /></th>
                <th style={{ width: 150 }}>Data</th>
                <th style={{ width: 170 }}>Nel file</th>
                <th style={{ width: 92 }}>Codice</th>
                <th>Autista · PDA alla data</th>
                <th style={{ width: 100 }}>Importo €</th>
                <th style={{ width: 170 }}>Descrizione / nota</th>
                <th style={{ width: 170 }}>Stato</th>
              </tr></thead>
              <tbody>
                {righe.map((r, i) => {
                  const st = stato(r);
                  const entrata = r.tipoRiga === 'ENTRATA';
                  return (
                    <tr key={r.riga} className={!r.includi || entrata ? 'is-off' : ''}>
                      <td><input type="checkbox" checked={r.includi && !entrata} disabled={entrata} onChange={(e) => set(i, { includi: e.target.checked })} aria-label={`Includi riga ${r.riga}`} /></td>
                      <td>
                        {entrata ? (r.data ? new Date(r.data).toLocaleDateString('it-IT', { timeZone: 'UTC' }) : '—') : (
                          <input className="ds-input aim-in" type="date" value={r.data ?? ''}
                            onChange={(e) => { set(i, { data: e.target.value || null }); if (r.codice && e.target.value) verifica(i, r.codice, e.target.value); }} />
                        )}
                      </td>
                      <td className="aim-ell" title={r.descrizioneFile}>{r.descrizioneFile}{entrata && r.entrata != null && <span className="aim-muted"> · entrata {fmtEur(r.entrata)}</span>}</td>
                      <td>
                        {!entrata && (
                          <input className={`ds-input aim-in ds-mono${r.found ? '' : ' is-ko'}`} value={r.codice}
                            onChange={(e) => set(i, { codice: e.target.value.toUpperCase(), found: false, autista: null, padroncino: null })}
                            onBlur={(e) => { if (e.target.value.trim()) verifica(i, e.target.value.trim(), r.data); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} placeholder="5018" />
                        )}
                      </td>
                      <td className="aim-ell">
                        {entrata ? <span className="aim-muted">—</span>
                          : r.verificando ? <span className="aim-muted">Verifico…</span>
                          : r.found ? <><span>{r.autista ?? <span className="aim-muted">senza nome</span>}</span> · <strong>{r.padroncino?.ragioneSociale ?? <span className="aim-warn">nessun PDA alla data</span>}</strong></>
                          : <span className="aim-muted">—</span>}
                      </td>
                      <td>
                        {!entrata && <input className={`ds-input aim-in aim-num${numero(r.importoStr) > 0 ? '' : ' is-ko'}`} inputMode="decimal" value={r.importoStr} onChange={(e) => set(i, { importoStr: e.target.value })} />}
                      </td>
                      <td>{!entrata && <input className="ds-input aim-in" value={r.descrizione} onChange={(e) => set(i, { descrizione: e.target.value })} placeholder="es. AD BLU" />}</td>
                      <td><span className={`aim-st is-${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {errore && <div className="aim-err">{errore}</div>}
          <div className="aim-foot">
            <Button onClick={reset} disabled={loading}>Scegli un altro file</Button>
            <span style={{ flex: 1 }} />
            <span className="aim-muted">Competenza: {/^\d{4}-\d{2}$/.test(mese) ? meseLabel(mese) : '—'}</span>
            <Button variant="primary" icon="check" onClick={conferma} disabled={loading || !valide.length}>
              {loading ? 'Importo…' : `Importa ${valide.length} acconti`}
            </Button>
          </div>
        </div>
      )}

      {fase === 'esito' && esito && (
        <div className="aim-wrap">
          <div className="aim-sum">
            <span><strong>{esito.creati}</strong> acconti registrati</span>
            {esito.errori > 0 && <span className="is-ko"><strong>{esito.errori}</strong> non registrati</span>}
          </div>
          {esito.errori > 0 && (
            <ul className="aim-help">{esito.esiti.filter((e) => e.esito === 'errore').map((e, k) => <li key={k}><strong>{e.codice}</strong> ({fmtEur(e.importo)}): {e.errore}</li>)}</ul>
          )}
          <div className="aim-foot"><span style={{ flex: 1 }} /><Button variant="primary" onClick={chiudi}>Fatto</Button></div>
        </div>
      )}
    </Modal>
  );
}
