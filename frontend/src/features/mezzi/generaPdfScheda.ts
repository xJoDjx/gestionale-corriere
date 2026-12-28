// Stampa della scheda automezzo (consegna / riconsegna), sullo stile della scheda cartacea:
// dati, disegno del mezzo con i punti dei danni numerati, elenco danni, pulizia, pneumatici, documenti, note e firme.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SchedaMezzo, VistaMezzo } from '../../lib/api';
import { DOTAZIONI, PULIZIA, PNEUMATICI, VISTE, livelloLabel, totaleFranchigie, vistaLabel, fmtDataOra } from './schedeMezzoCostanti';

const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dt = (d?: string | null) => (d ? new Date(d).toLocaleDateString('it-IT') : '');

export interface DatiMezzoPdf {
  targa: string;
  marca?: string | null;
  modello?: string | null;
  elettrico?: boolean;
  azienda?: string | null;
}

type Foto = { nome: string; dataUrl: string; w: number; h: number };

const cacheImg = new Map<string, Promise<string>>();
function imgDataUrl(src: string): Promise<string> {
  if (!cacheImg.has(src)) {
    cacheImg.set(src, fetch(src).then(r => r.blob()).then(b => new Promise<string>((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.onerror = rej; fr.readAsDataURL(b);
    })));
  }
  return cacheImg.get(src)!;
}

const COLORI: Record<string, [number, number, number]> = { nuovo: [220, 38, 38], gia: [113, 113, 122], cons: [37, 99, 235] };

/** Scheda compilata; con `vuota` stampa il modulo da compilare a mano. `foto` vanno in fondo. */
export async function generaPdfScheda(s: SchedaMezzo | null, m: DatiMezzoPdf, foto: Foto[] = []) {
  const vuota = !s;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14;
  const riconsegna = s?.tipo === 'RICONSEGNA';
  const danni = s?.danni ?? [];

  doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text('SCHEDA AUTOMEZZO', W / 2, 15, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90);
  doc.text(vuota ? 'Consegna  [   ]        Riconsegna  [   ]' : riconsegna ? 'Riconsegna del mezzo' : 'Consegna del mezzo', W / 2, 20.5, { align: 'center' });
  if (m.azienda) { doc.setFontSize(8.5); doc.text(m.azienda, W - M, 12, { align: 'right' }); }
  doc.setTextColor(0);

  const v = (x?: string | number | null) => (vuota ? '' : x == null || x === '' ? '—' : String(x));
  autoTable(doc, {
    startY: 24, theme: 'grid', margin: { left: M, right: M },
    styles: { fontSize: 9, cellPadding: 1.8, minCellHeight: vuota ? 7 : 0 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30, fillColor: [244, 244, 245] }, 2: { fontStyle: 'bold', cellWidth: 30, fillColor: [244, 244, 245] } },
    body: [
      ['Automezzo targato', m.targa + ([m.marca, m.modello].filter(Boolean).length ? `  ·  ${[m.marca, m.modello].filter(Boolean).join(' ')}` : ''), 'Data', v(dt(s?.data))],
      [riconsegna ? 'Riconsegnato da' : 'Consegnato a', v(s?.padroncino?.ragioneSociale), 'Autista', v(s?.autista)],
      ['Km', v(s?.km != null ? s.km.toLocaleString('it-IT') : null), m.elettrico ? 'Batteria' : 'Carburante', vuota ? 'Vuoto  1/4  1/2  3/4  Pieno' : v(livelloLabel(s?.carburante))],
    ],
  });
  let y = (doc as any).lastAutoTable.finalY + 6;

  // ── disegno del mezzo ──
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
  doc.text("Stato dell'automezzo", W / 2, y, { align: 'center' }); y += 3;
  const gap = 4;
  const L = (W - 2 * M - 2 * gap) / (1 + 0.444 + 0.424);
  const colW = { sx: L, mid: L * 0.444, dx: L * 0.424 };
  const pos: Record<VistaMezzo, { x: number; y: number; w: number; h: number }> = {} as any;
  const vi = (k: VistaMezzo) => VISTE.find(x => x.key === k)!;
  const place = (k: VistaMezzo, x: number, yy: number, w: number) => { const q = vi(k); pos[k] = { x, y: yy, w, h: w * q.h / q.w }; };
  place('destro', M, y, colW.sx);
  place('sinistro', M, pos.destro.y + pos.destro.h + 3, colW.sx);
  place('alto', M + colW.sx + gap, y, colW.mid);
  place('posteriore', M + colW.sx + colW.mid + 2 * gap, y, colW.dx);
  place('anteriore', M + colW.sx + colW.mid + 2 * gap, pos.posteriore.y + pos.posteriore.h + 3, colW.dx);
  for (const q of VISTE) {
    try { doc.addImage(await imgDataUrl(q.img), 'PNG', pos[q.key].x, pos[q.key].y, pos[q.key].w, pos[q.key].h); } catch { /* immagine non disponibile */ }
  }
  danni.forEach((d, i) => {
    if (!d.vista || d.x == null || d.y == null || !pos[d.vista]) return;
    const p = pos[d.vista];
    const cx = p.x + d.x * p.w, cy = p.y + d.y * p.h;
    const col = COLORI[!riconsegna ? 'cons' : d.preesistente ? 'gia' : 'nuovo'];
    doc.setFillColor(...col); doc.setDrawColor(255); doc.setLineWidth(0.5);
    doc.circle(cx, cy, 2.3, 'FD');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
    doc.text(String(i + 1), cx, cy + 0.9, { align: 'center' });
  });
  doc.setTextColor(0); doc.setLineWidth(0.2);
  y = Math.max(pos.sinistro.y + pos.sinistro.h, pos.alto.y + pos.alto.h, pos.anteriore.y + pos.anteriore.h) + 4;
  if (!vuota && danni.some(d => d.vista)) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100);
    const leg = riconsegna ? 'Rosso: danno nuovo · Grigio: già presente' : 'Blu: danno presente alla consegna';
    doc.text(leg, W - M, y - 1, { align: 'right' }); doc.setTextColor(0); y += 2;
  }

  // ── danni ──
  if (vuota) {
    autoTable(doc, {
      startY: y, theme: 'grid', margin: { left: M, right: M }, styles: { fontSize: 8.5, cellPadding: 1.6, minCellHeight: 7 },
      headStyles: { fillColor: [39, 39, 42] },
      head: [['#', 'Zona', 'Danno', 'Già presente', 'Franchigia']],
      columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 30 }, 3: { cellWidth: 24 }, 4: { cellWidth: 24 } },
      body: Array.from({ length: 5 }, () => ['', '', '', '', '']),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  } else {
    autoTable(doc, {
      startY: y, theme: 'grid', margin: { left: M, right: M }, styles: { fontSize: 8.5, cellPadding: 1.6 },
      headStyles: { fillColor: [39, 39, 42] },
      head: [['#', 'Zona', 'Nota', 'Inserito il', 'Stato', ...(riconsegna ? ['Franchigia'] : [])]],
      columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 27 }, 3: { cellWidth: 27 }, 4: { cellWidth: 22 }, 5: { cellWidth: 22, halign: 'right' } },
      body: danni.length
        ? danni.map((d, i) => [d.vista ? String(i + 1) : '–', d.vista ? vistaLabel(d.vista) : d.zona, d.descrizione + ((d.fotoIds ?? []).length ? `  (${(d.fotoIds ?? []).length} foto)` : ''), fmtDataOra(d.inseritoIl),
            !riconsegna ? 'Presente' : d.preesistente ? 'Già presente' : 'Nuovo',
            ...(riconsegna ? [!d.preesistente && d.franchigia != null && d.franchigia !== '' ? eur(Number(d.franchigia)) : ''] : [])])
        : [[{ content: 'Nessun danno rilevato', colSpan: riconsegna ? 6 : 5, styles: { halign: 'center', textColor: 110 } }]],
      foot: riconsegna && totaleFranchigie(danni) > 0
        ? [[{ content: 'Totale franchigie da addebitare', colSpan: 5, styles: { halign: 'right' } }, { content: eur(totaleFranchigie(danni)), styles: { halign: 'right' } }]]
        : undefined,
      footStyles: { fillColor: [254, 242, 242], textColor: [153, 27, 27], fontStyle: 'bold' },
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // ── note ──
  if (y > 230) { doc.addPage(); y = 18; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Note', M, y); y += 4.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  if (s?.note) {
    const lines = doc.splitTextToSize(s.note, W - 2 * M);
    doc.text(lines, M, y); y += lines.length * 4.2 + 3;
  } else {
    doc.setDrawColor(150);
    for (let i = 0; i < (vuota ? 3 : 1); i++) { y += 6; doc.line(M, y, W - M, y); }
    y += 5;
  }

  // ── pulizia, pneumatici, documenti ──
  if (y > 235) { doc.addPage(); y = 18; }
  const box = (x: number, yy: number, on: boolean) => {
    doc.setDrawColor(60); doc.setLineWidth(0.3); doc.roundedRect(x, yy - 3.3, 5.5, 4, 0.8, 0.8, 'S');
    if (on) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('X', x + 2.75, yy - 0.2, { align: 'center' }); doc.setFont('helvetica', 'normal'); }
  };
  const riga = (titolo: string, voci: { label: string; on: boolean }[]) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(titolo, M, y);
    let x = M + 40;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    for (const vv of voci) {
      doc.text(vv.label, x, y); x += doc.getTextWidth(vv.label) + 2; box(x, y, vv.on); x += 11;
    }
    y += 7;
  };
  riga('Stato di pulizia', PULIZIA.map(p => ({ label: p.label, on: s?.pulizia === p.v })));
  riga('Stato pneumatici', PNEUMATICI.map(p => ({ label: p.label, on: s?.pneumatici === p.v })));
  const dot = s?.dotazioni ?? {};
  const voci = DOTAZIONI.filter(d => !d.soloElettrico || m.elettrico);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text('Documenti e dotazioni', M, y); y += 5.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  const cw = (W - 2 * M) / 3;
  voci.forEach((d, i) => {
    const cx = M + (i % 3) * cw, cy = y + Math.floor(i / 3) * 6.5;
    box(cx, cy, !!dot[d.key]); doc.text(d.label, cx + 7.5, cy);
  });
  y += Math.ceil(voci.length / 3) * 6.5;
  doc.text(`Nr. lucchetti in dotazione: ${s?.nLucchetti != null ? s.nLucchetti : vuota ? '______' : '—'}`, M, y); y += 4;
  if (!vuota && s?.compilataDa) { doc.setTextColor(100); doc.text(`Compilata da ${s.compilataDa}`, W - M, y - 4, { align: 'right' }); doc.setTextColor(0); }

  // ── firme ──
  if (y + 6 > 274) { doc.addPage(); y = 20; }
  else y = Math.min(274, Math.max(y + 6, 262));
  doc.setFontSize(9); doc.setDrawColor(120);
  const fw = (W - 2 * M - 16) / 2;
  doc.text(vuota ? 'Firma del padroncino / autista' : riconsegna ? 'Firma di chi riconsegna il mezzo' : 'Firma di chi riceve il mezzo', M, y);
  doc.text("Firma per l'azienda", M + fw + 16, y);
  doc.line(M, y + 12, M + fw, y + 12);
  doc.line(M + fw + 16, y + 12, W - M, y + 12);
  doc.setFontSize(7.5); doc.setTextColor(110);
  doc.text('Il firmatario conferma lo stato del mezzo e i danni indicati in questa scheda.', M, y + 18);
  doc.setTextColor(0);

  // ── foto ──
  if (foto.length) {
    doc.addPage();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text(`Foto · ${m.targa} · ${dt(s?.data)}`, M, 16);
    const cellW = (W - 2 * M - 6) / 2, cellH = 78;
    let fx = 0, fy = 22;
    for (const f of foto) {
      if (fy + cellH > 287) { doc.addPage(); fy = 16; }
      const r = Math.min(cellW / f.w, (cellH - 6) / f.h);
      const w = f.w * r, h = f.h * r;
      const x = M + fx * (cellW + 6);
      try { doc.addImage(f.dataUrl, 'JPEG', x + (cellW - w) / 2, fy, w, h); } catch { /* immagine non supportata */ }
      const punto = f.nome.startsWith('Punto ');
      doc.setFont('helvetica', punto ? 'bold' : 'normal'); doc.setFontSize(punto ? 9 : 7.5); doc.setTextColor(punto ? 30 : 110);
      doc.text(f.nome, x, fy + cellH - 1, { maxWidth: cellW });
      doc.setTextColor(0);
      fx++;
      if (fx === 2) { fx = 0; fy += cellH + 4; }
    }
  }

  const nome = vuota
    ? `Scheda automezzo ${m.targa} (da compilare).pdf`
    : `Scheda ${riconsegna ? 'riconsegna' : 'consegna'} ${m.targa} ${dt(s!.data).replace(/\//g, '-')}.pdf`;
  doc.save(nome);
}
