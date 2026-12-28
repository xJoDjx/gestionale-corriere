import type { DannoScheda, VistaMezzo } from '../../lib/api';
import imgDestro from '../../assets/mezzo/destro.png';
import imgSinistro from '../../assets/mezzo/sinistro.png';
import imgAlto from '../../assets/mezzo/alto.png';
import imgPosteriore from '../../assets/mezzo/posteriore.png';
import imgAnteriore from '../../assets/mezzo/anteriore.png';

/** Le 5 viste del mezzo, come sulla scheda cartacea (larghezza/altezza delle immagini in px) */
export const VISTE: { key: VistaMezzo; label: string; img: string; w: number; h: number }[] = [
  { key: 'destro', label: 'Lato destro', img: imgDestro, w: 608, h: 288 },
  { key: 'sinistro', label: 'Lato sinistro', img: imgSinistro, w: 608, h: 283 },
  { key: 'alto', label: 'Dall\'alto', img: imgAlto, w: 256, h: 542 },
  { key: 'posteriore', label: 'Posteriore', img: imgPosteriore, w: 255, h: 284 },
  { key: 'anteriore', label: 'Anteriore', img: imgAnteriore, w: 254, h: 281 },
];
export const vistaLabel = (v?: string | null) => VISTE.find(x => x.key === v)?.label ?? '';

export const ZONE_DANNO = [
  'Anteriore', 'Posteriore', 'Lato sinistro', 'Lato destro', 'Dall\'alto', 'Tetto',
  'Parabrezza / vetri', 'Specchietti', 'Fari / luci', 'Cerchi / gomme',
  'Interno / abitacolo', 'Vano di carico', 'Meccanica', 'Altro',
];

export const DOTAZIONI: { key: string; label: string; soloElettrico?: boolean }[] = [
  { key: 'libretto', label: 'Carta di circolazione' },
  { key: 'assicurazione', label: 'Tagliando assicurativo' },
  { key: 'lucchetti', label: 'Lucchetti idonei' },
  { key: 'chiavi', label: 'Chiavi' },
  { key: 'chiaviScorta', label: 'Chiavi di scorta' },
  { key: 'triangolo', label: 'Triangolo' },
  { key: 'giubbotto', label: 'Giubbotto catarifrangente' },
  { key: 'ruotaScorta', label: 'Ruota di scorta / kit gonfiaggio' },
  { key: 'cric', label: 'Cric e chiave ruote' },
  { key: 'cartaCarburante', label: 'Carta carburante' },
  { key: 'cavoRicarica', label: 'Cavo di ricarica', soloElettrico: true },
];

export const PULIZIA = [{ v: 'BUONO', label: 'Buono' }, { v: 'MEDIO', label: 'Medio' }, { v: 'PESSIMO', label: 'Pessimo' }] as const;
export const PNEUMATICI = [{ v: 'BUONI', label: 'Buoni' }, { v: 'MEDI', label: 'Stato medio' }, { v: 'DA_SOSTITUIRE', label: 'Usurati da sostituire' }] as const;

export const LIVELLI = [
  { v: 0, label: 'Vuoto' }, { v: 25, label: '1/4' }, { v: 50, label: '1/2' }, { v: 75, label: '3/4' }, { v: 100, label: 'Pieno' },
];

export const livelloLabel = (v?: number | null) =>
  v == null ? '' : LIVELLI.find(l => l.v === v)?.label ?? `${v}%`;

/** "28/12/2026 15:30" */
export const fmtDataOra = (d?: string | null) => {
  if (!d) return '';
  const x = new Date(d);
  return `${x.toLocaleDateString('it-IT')} ${x.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Somma delle franchigie dei danni nuovi (quelli già presenti non si addebitano) */
export const totaleFranchigie = (danni: DannoScheda[]) =>
  Math.round(danni.reduce((t, d) => t + (!d.preesistente && d.franchigia != null && d.franchigia !== '' && !isNaN(Number(d.franchigia)) ? Number(d.franchigia) : 0), 0) * 100) / 100;
