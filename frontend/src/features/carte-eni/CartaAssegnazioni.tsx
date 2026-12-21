// Storico di chi ha avuto una carta ENI (utilizzatore, padroncino, targa per periodo),
// con consegna a una nuova persona, restituzione e correzione delle righe.
import { useCallback, useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { Button, IconButton, Empty } from '../../components/ds';
import { carteEniApi } from '../../lib/api';
import type { AssegnazioneCartaEni, CartaEni } from '../../lib/api';

const oggi = () => new Date().toISOString().slice(0, 10);
const iso = (d?: string | null) => (d ? d.slice(0, 10) : '');
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString('it-IT', { timeZone: 'UTC' }) : '');

interface Pad { id: string; ragioneSociale: string }
type Form = { utilizzatore: string; padroncinoId: string; targa: string; dataInizio: string; dataFine: string; note: string };

export default function CartaAssegnazioni({ carta, padroncini, onClose, onChange, apriModifica: apriSubito = false }: {
  carta: CartaEni; padroncini: Pad[]; onClose: () => void; onChange: () => void;
  /** Apre subito la modifica dell'assegnazione in corso (es. clic su targa o padroncino in tabella) */
  apriModifica?: boolean;
}) {
  const [righe, setRighe] = useState<AssegnazioneCartaEni[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState('');
  const [saving, setSaving] = useState(false);
  const [modo, setModo] = useState<'nessuno' | 'consegna' | 'restituisci' | { modifica: string }>('nessuno');
  const [f, setF] = useState<Form>({ utilizzatore: '', padroncinoId: '', targa: '', dataInizio: oggi(), dataFine: '', note: '' });
  const [dataRest, setDataRest] = useState(oggi());

  const carica = useCallback(async () => {
    setLoading(true);
    try { setRighe(await carteEniApi.listAssegnazioni(carta.id)); }
    catch (e: any) { setErrore(e?.message ?? 'Impossibile caricare lo storico'); }
    finally { setLoading(false); }
  }, [carta.id]);
  useEffect(() => { carica(); }, [carica]);
  // Clic su targa/padroncino in tabella: apre direttamente la modifica di chi ha la carta adesso
  const [aperturaFatta, setAperturaFatta] = useState(false);
  useEffect(() => {
    if (!apriSubito || aperturaFatta || loading) return;
    setAperturaFatta(true);
    const att = righe.find((r) => !r.dataFine);
    if (att) apriModifica(att); else apriConsegna();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apriSubito, aperturaFatta, loading, righe]);

  const inCorso = righe.find((r) => !r.dataFine) ?? null;
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: k === 'targa' ? e.target.value.toUpperCase() : e.target.value }));

  const apriConsegna = () => {
    setErrore('');
    setF({ utilizzatore: '', padroncinoId: '', targa: '', dataInizio: oggi(), dataFine: '', note: '' });
    setModo('consegna');
  };
  const apriModifica = (r: AssegnazioneCartaEni) => {
    setErrore('');
    setF({ utilizzatore: r.utilizzatore ?? '', padroncinoId: r.padroncinoId ?? '', targa: r.targa ?? '', dataInizio: iso(r.dataInizio), dataFine: iso(r.dataFine), note: r.note ?? '' });
    setModo({ modifica: r.id });
  };

  const esegui = async (fn: () => Promise<unknown>) => {
    setSaving(true); setErrore('');
    try { await fn(); setModo('nessuno'); await carica(); onChange(); }
    catch (e: any) { setErrore(e?.message ?? 'Operazione non riuscita'); }
    finally { setSaving(false); }
  };

  const salvaConsegna = () => {
    if (!f.utilizzatore.trim() && !f.padroncinoId && !f.targa.trim()) { setErrore('Indica almeno utilizzatore, padroncino o targa'); return; }
    if (!f.dataInizio) { setErrore('Indica la data di consegna'); return; }
    esegui(() => carteEniApi.assegna(carta.id, {
      utilizzatore: f.utilizzatore.trim() || undefined, padroncinoId: f.padroncinoId || undefined,
      targa: f.targa.trim() || undefined, dataInizio: f.dataInizio, note: f.note.trim() || undefined,
    }));
  };
  const salvaModifica = (id: string) => {
    if (!f.dataInizio) { setErrore('La data di inizio è obbligatoria'); return; }
    esegui(() => carteEniApi.aggiornaAssegnazione(id, {
      utilizzatore: f.utilizzatore, padroncinoId: f.padroncinoId, targa: f.targa, note: f.note,
      dataInizio: f.dataInizio, dataFine: f.dataFine || null,
    }));
  };

  const campi = (conFine: boolean) => (
    <div className="cea-form">
      <label className="ds-field"><span>Utilizzatore</span>
        <input className="ds-input" value={f.utilizzatore} onChange={set('utilizzatore')} placeholder="Nome autista" autoFocus />
      </label>
      <label className="ds-field"><span>Padroncino</span>
        <select className="ds-input" value={f.padroncinoId} onChange={set('padroncinoId')}>
          <option value="">Nessun padroncino</option>
          {padroncini.map((p) => <option key={p.id} value={p.id}>{p.ragioneSociale}</option>)}
        </select>
      </label>
      <label className="ds-field"><span>Targa</span>
        <input className="ds-input ds-mono" value={f.targa} onChange={set('targa')} placeholder="GL905JT" />
      </label>
      <label className="ds-field"><span>{conFine ? 'Dal' : 'Consegnata il'}</span>
        <input className="ds-input" type="date" value={f.dataInizio} onChange={set('dataInizio')} />
      </label>
      {conFine && (
        <label className="ds-field"><span>Al (vuoto = in corso)</span>
          <input className="ds-input" type="date" value={f.dataFine} onChange={set('dataFine')} />
        </label>
      )}
      <label className="ds-field cea-full"><span>Note</span>
        <input className="ds-input" value={f.note} onChange={set('note')} placeholder="Es. consegnata con modulo firmato" />
      </label>
    </div>
  );

  return (
    <Modal open onClose={onClose} width={720} title={`Assegnazioni carta ${carta.numeroCarta}`}
      subtitle="Chi ha avuto la carta e quando · i rifornimenti vengono attribuiti a chi aveva la carta quel giorno">
      <div className="cea-wrap">
        <div className="cea-now">
          <div>
            <div className="cea-now-l">Ce l'ha adesso</div>
            {inCorso ? (
              <div className="cea-now-v">
                <strong>{inCorso.utilizzatore || 'Senza nome'}</strong>
                {inCorso.padroncino && <> · {inCorso.padroncino.ragioneSociale}</>}
                {inCorso.targa && <> · <span className="ds-mono">{inCorso.targa}</span></>}
                <span className="cea-muted"> · dal {fmt(inCorso.dataInizio)}</span>
              </div>
            ) : <div className="cea-now-v cea-muted">Nessuno: carta libera</div>}
          </div>
          <span style={{ flex: 1 }} />
          {inCorso && <Button onClick={() => { setErrore(''); setDataRest(oggi()); setModo('restituisci'); }} disabled={saving}>Restituita</Button>}
          <Button variant="primary" icon="swap" onClick={apriConsegna} disabled={saving}>{inCorso ? 'Consegna a un altro' : 'Consegna'}</Button>
        </div>

        {modo === 'consegna' && (
          <div className="cea-box">
            <div className="cea-box-t">{inCorso ? `Nuovo utilizzatore · l'assegnazione di ${inCorso.utilizzatore || 'chi ce l’ha ora'} si chiude alla data di consegna` : 'Consegna della carta'}</div>
            {campi(false)}
            <div className="cea-actions">
              <Button onClick={() => setModo('nessuno')} disabled={saving}>Annulla</Button>
              <Button variant="primary" onClick={salvaConsegna} disabled={saving}>{saving ? 'Salvataggio…' : 'Conferma consegna'}</Button>
            </div>
          </div>
        )}

        {modo === 'restituisci' && inCorso && (
          <div className="cea-box">
            <div className="cea-box-t">Restituzione · la carta torna libera</div>
            <div className="cea-form">
              <label className="ds-field"><span>Restituita il</span>
                <input className="ds-input" type="date" value={dataRest} onChange={(e) => setDataRest(e.target.value)} />
              </label>
            </div>
            <div className="cea-actions">
              <Button onClick={() => setModo('nessuno')} disabled={saving}>Annulla</Button>
              <Button variant="primary" onClick={() => esegui(() => carteEniApi.restituisci(carta.id, dataRest))} disabled={saving || !dataRest}>
                {saving ? 'Salvataggio…' : 'Conferma restituzione'}
              </Button>
            </div>
          </div>
        )}

        {errore && <div className="cea-err">{errore}</div>}

        <div className="cea-h">Storico</div>
        {loading ? <Empty>Caricamento…</Empty>
          : righe.length === 0 ? <Empty>Nessuna assegnazione registrata.</Empty>
          : (
            <ul className="cea-list">
              {righe.map((r) => {
                const inModifica = typeof modo === 'object' && modo.modifica === r.id;
                return (
                  <li key={r.id} className={r.dataFine ? '' : 'is-now'}>
                    {inModifica ? (
                      <div className="cea-box" style={{ margin: 0 }}>
                        <div className="cea-box-t">{r.dataFine ? 'Correggi questa assegnazione' : 'Modifica chi ha la carta adesso'} · targa, padroncino, nome o date, senza creare una nuova assegnazione</div>
                        {!r.dataFine && <div className="cea-muted">Se la carta è passata a un'altra persona da una certa data, usa invece «Consegna a un altro»: così resta lo storico.</div>}
                        {campi(true)}
                        <div className="cea-actions">
                          <Button onClick={() => setModo('nessuno')} disabled={saving}>Annulla</Button>
                          <Button variant="primary" onClick={() => salvaModifica(r.id)} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva correzione'}</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="cea-row">
                        <span className="cea-dot" aria-hidden="true" />
                        <div className="cea-main">
                          <div>
                            <strong>{r.utilizzatore || 'Senza nome'}</strong>
                            {r.padroncino && <> · {r.padroncino.ragioneSociale}</>}
                            {r.targa && <> · <span className="ds-mono">{r.targa}</span></>}
                          </div>
                          <div className="cea-muted">
                            dal {fmt(r.dataInizio)} {r.dataFine ? `al ${fmt(r.dataFine)}` : '· in corso'}{r.note ? ` · ${r.note}` : ''}
                          </div>
                        </div>
                        <IconButton icon="edit" label="Correggi" onClick={() => apriModifica(r)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </Modal>
  );
}
