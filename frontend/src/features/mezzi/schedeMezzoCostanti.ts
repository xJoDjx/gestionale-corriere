import type { DannoScheda } from '../../lib/api';

export const ZONE_DANNO = [
  'Anteriore', 'Posteriore', 'Lato sinistro', 'Lato destro', 'Tetto',
  'Parabrezza / vetri', 'Specchietti', 'Fari / luci', 'Cerchi / gomme',
  'Interno / abitacolo', 'Vano di carico', 'Meccanica', 'Altro',
];

export const DOTAZIONI: { key: string; label: string; soloElettrico?: boolean }[] = [
  { key: 'libretto', label: 'Libretto di circolazione' },
  { key: 'assicurazione', label: 'Certificato di assicurazione' },
  { key: 'chiavi', label: 'Chiavi' },
  { key: 'chiaviScorta', label: 'Chiavi di scorta' },
  { key: 'triangolo', label: 'Triangolo' },
  { key: 'giubbotto', label: 'Giubbotto catarifrangente' },
  { key: 'ruotaScorta', label: 'Ruota di scorta / kit gonfiaggio' },
  { key: 'cric', label: 'Cric e chiave ruote' },
  { key: 'cartaCarburante', label: 'Carta carburante' },
  { key: 'cavoRicarica', label: 'Cavo di ricarica', soloElettrico: true },
];

export const LIVELLI = [
  { v: 0, label: 'Vuoto' }, { v: 25, label: '1/4' }, { v: 50, label: '1/2' }, { v: 75, label: '3/4' }, { v: 100, label: 'Pieno' },
];

export const livelloLabel = (v?: number | null) =>
  v == null ? '' : LIVELLI.find(l => l.v === v)?.label ?? `${v}%`;

/** Somma delle franchigie dei danni nuovi (quelli già presenti non si addebitano) */
export const totaleFranchigie = (danni: DannoScheda[]) =>
  Math.round(danni.reduce((t, d) => t + (!d.preesistente && d.franchigia != null && d.franchigia !== '' && !isNaN(Number(d.franchigia)) ? Number(d.franchigia) : 0), 0) * 100) / 100;
