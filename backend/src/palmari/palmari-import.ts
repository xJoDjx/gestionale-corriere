// Import massivo palmari da Excel (lista fornitore): ASSET · COMPONENTE · IMEI - S/N · FORNITO IL · PDA · Autista
// Due passi: anteprima (nessuna scrittura) e conferma (crea/aggiorna/assegna).
import * as XLSX from 'xlsx';

export interface RigaImportPalmare {
  riga: number;
  asset: string;
  componente: string | null;
  modello: string | null;
  imei: string | null;
  fornitoIl: string | null;   // yyyy-mm-dd
  pda: string | null;
  autista: string | null;
}

const norm = (s: any) => String(s ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
const FORME = /\b(S ?R ?L ?S|S ?R ?L|S ?P ?A|S ?N ?C|S ?A ?S|SOC|SOCIETA|COOP|UNIPERSONALE|DI|E|SERVIZI)\b/g;
export const normNomeAzienda = (s: any) => norm(s).replace(FORME, ' ').replace(/\s+/g, ' ').trim();

function trovaColonna(header: any[], ...chiavi: string[]): number {
  const h = header.map((x) => norm(x));
  for (const k of chiavi) {
    const i = h.findIndex((x) => x === k || x.startsWith(k + ' ') || x.includes(k));
    if (i >= 0) return i;
  }
  return -1;
}

function toIsoDate(v: any): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let y = +m[3]; if (y < 100) y += 2000;
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (/^\d{5}$/.test(s)) { // numero seriale Excel
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

/** "PALMAREVOLUTION - XCOVER 6 PRO" → "XCOVER 6 PRO" */
export function modelloDaComponente(c: string | null): string | null {
  if (!c) return null;
  const parti = c.split(/\s+-\s+/);
  return (parti.length > 1 ? parti.slice(1).join(' - ') : c).trim() || null;
}

export function leggiFileImport(buffer: Buffer): RigaImportPalmare[] {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const out: RigaImportPalmare[] = [];
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    if (!ws) continue;
    const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
    // riga di intestazione: la prima che contiene "ASSET"
    const hi = rows.findIndex((r) => (r ?? []).some((c) => norm(c) === 'ASSET'));
    if (hi < 0) continue;
    const h = rows[hi];
    const cAsset = trovaColonna(h, 'ASSET');
    const cComp = trovaColonna(h, 'COMPONENTE', 'MODELLO');
    const cImei = trovaColonna(h, 'IMEI', 'S N', 'SERIALE');
    const cData = trovaColonna(h, 'FORNITO', 'DATA');
    const cPda = trovaColonna(h, 'PDA', 'PADRONCINO');
    const cAut = trovaColonna(h, 'AUTISTA');
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] ?? [];
      const asset = r[cAsset] != null ? String(r[cAsset]).trim().replace(/\.0+$/, '') : '';
      if (!asset) continue;
      const comp = cComp >= 0 && r[cComp] != null ? String(r[cComp]).trim() : null;
      const imeiRaw = cImei >= 0 ? r[cImei] : null;
      const imei = imeiRaw != null && String(imeiRaw).trim() !== ''
        ? (typeof imeiRaw === 'number' ? BigInt(Math.round(imeiRaw)).toString() : String(imeiRaw).trim())
        : null;
      out.push({
        riga: i + 1,
        asset,
        componente: comp,
        modello: modelloDaComponente(comp),
        imei,
        fornitoIl: cData >= 0 ? toIsoDate(r[cData]) : null,
        pda: cPda >= 0 && r[cPda] != null && String(r[cPda]).trim() ? String(r[cPda]).trim() : null,
        autista: cAut >= 0 && r[cAut] != null && String(r[cAut]).trim() ? String(r[cAut]).trim().replace(/\.0+$/, '') : null,
      });
    }
  }
  return out;
}

/** Abbina il nome PDA dell'Excel (es. "Geniale") a un padroncino ("GENIALE S.R.L.S."). Null se nessuno o ambiguo. */
export function abbinaPadroncino(pda: string | null, padroncini: { id: string; ragioneSociale: string }[]): string | null {
  if (!pda) return null;
  const q = normNomeAzienda(pda);
  if (!q) return null;
  const pn = padroncini.map((p) => ({ id: p.id, n: normNomeAzienda(p.ragioneSociale) }));
  const esatti = pn.filter((p) => p.n === q);
  if (esatti.length === 1) return esatti[0].id;
  const inizia = pn.filter((p) => p.n.startsWith(q + ' ') || q.startsWith(p.n + ' '));
  if (inizia.length === 1) return inizia[0].id;
  const contiene = pn.filter((p) => (` ${p.n} `).includes(` ${q} `));
  if (contiene.length === 1) return contiene[0].id;
  return null;
}
