// Stampa della scheda automezzo (consegna / riconsegna) con spazi per le firme.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SchedaMezzo } from '../../lib/api';
import { DOTAZIONI, livelloLabel, totaleFranchigie } from './schedeMezzoCostanti';

const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dt = (d?: string | null) => (d ? new Date(d).toLocaleDateString('it-IT') : '');

export interface DatiMezzoPdf {
  targa: string;
  marca?: string | null;
  modello?: string | null;
  elettrico?: boolean;
  azienda?: string | null;
}

/** Restituisce il PDF; `foto` sono immagini già caricate come data URL (facoltative). */
export function generaPdfScheda(s: SchedaMezzo, m: DatiMezzoPdf, foto: { nome: string; dataUrl: string; w: number; h: number }[] = []) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14;
  const consegna = s.tipo === 'CONSEGNA';

  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text(consegna ? 'Scheda di consegna automezzo' : 'Scheda di riconsegna automezzo', M, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90);
  if (m.azienda) doc.text(m.azienda, W - M, 18, { align: 'right' });
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 24, theme: 'grid', margin: { left: M, right: M },
    styles: { fontSize: 9.5, cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34, fillColor: [244, 244, 245] }, 2: { fontStyle: 'bold', cellWidth: 34, fillColor: [244, 244, 245] } },
    body: [
      ['Targa', m.targa, 'Data', dt(s.data)],
      ['Veicolo', [m.marca, m.modello].filter(Boolean).join(' ') || '—', consegna ? 'Consegnato a' : 'Riconsegnato da', s.padroncino?.ragioneSociale ?? '—'],
      ['Autista', s.autista || '—', 'Km', s.km != null ? s.km.toLocaleString('it-IT') : '—'],
      [m.elettrico ? 'Batteria' : 'Carburante', livelloLabel(s.carburante) || '—', 'Compilata da', s.compilataDa || '—'],
    ],
  });

  let y = (doc as any).lastAutoTable.finalY + 6;
  const dot = s.dotazioni ?? {};
  const voci = DOTAZIONI.filter(d => !d.soloElettrico || m.elettrico);
  if (Object.keys(dot).length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Dotazioni', M, y); y += 2;
    const righe: string[][] = [];
    for (let i = 0; i < voci.length; i += 2) {
      const r = [voci[i], voci[i + 1]].filter(Boolean).flatMap(v => [v.label, dot[v.key] ? 'Sì' : 'No']);
      while (r.length < 4) r.push('');
      righe.push(r);
    }
    autoTable(doc, {
      startY: y, theme: 'grid', margin: { left: M, right: M }, styles: { fontSize: 9, cellPadding: 1.8 },
      columnStyles: { 1: { cellWidth: 16, halign: 'center' }, 3: { cellWidth: 16, halign: 'center' } },
      body: righe,
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Danni rilevati', M, y); y += 2;
  autoTable(doc, {
    startY: y, theme: 'grid', margin: { left: M, right: M }, styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [39, 39, 42] },
    head: [['Zona', 'Descrizione', 'Stato', 'Franchigia']],
    columnStyles: { 0: { cellWidth: 36 }, 2: { cellWidth: 28 }, 3: { cellWidth: 26, halign: 'right' } },
    body: s.danni.length
      ? s.danni.map(d => [d.zona, d.descrizione, d.preesistente ? 'Già presente' : (consegna ? 'Presente' : 'Nuovo'),
          !d.preesistente && d.franchigia != null && d.franchigia !== '' ? eur(Number(d.franchigia)) : ''])
      : [[{ content: 'Nessun danno rilevato', colSpan: 4, styles: { halign: 'center', textColor: 110 } }]],
    foot: !consegna && totaleFranchigie(s.danni) > 0
      ? [[{ content: 'Totale franchigie da addebitare', colSpan: 3, styles: { halign: 'right' } }, { content: eur(totaleFranchigie(s.danni)), styles: { halign: 'right' } }]]
      : undefined,
    footStyles: { fillColor: [254, 242, 242], textColor: [153, 27, 27], fontStyle: 'bold' },
  });
  y = (doc as any).lastAutoTable.finalY + 6;

  if (s.note) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Note', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(s.note, W - 2 * M);
    doc.text(lines, M, y); y += lines.length * 4.5 + 4;
  }

  // firme
  if (y > 255) { doc.addPage(); y = 20; }
  y = Math.max(y + 6, 250);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setDrawColor(120);
  const colW = (W - 2 * M - 16) / 2;
  doc.text(consegna ? 'Firma di chi riceve il mezzo' : 'Firma di chi riconsegna il mezzo', M, y);
  doc.text('Firma per l\'azienda', M + colW + 16, y);
  doc.line(M, y + 14, M + colW, y + 14);
  doc.line(M + colW + 16, y + 14, W - M, y + 14);
  doc.setFontSize(8); doc.setTextColor(110);
  doc.text('Il firmatario conferma lo stato del mezzo e i danni indicati in questa scheda.', M, y + 21);
  doc.setTextColor(0);

  // foto
  if (foto.length) {
    doc.addPage();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text(`Foto · ${m.targa} · ${dt(s.data)}`, M, 16);
    const cellW = (W - 2 * M - 6) / 2, cellH = 78;
    let fx = 0, fy = 22;
    for (const f of foto) {
      if (fy + cellH > 287) { doc.addPage(); fy = 16; }
      const r = Math.min(cellW / f.w, (cellH - 6) / f.h);
      const w = f.w * r, h = f.h * r;
      const x = M + fx * (cellW + 6);
      try { doc.addImage(f.dataUrl, 'JPEG', x + (cellW - w) / 2, fy, w, h); } catch { /* immagine non supportata */ }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(110);
      doc.text(f.nome, x, fy + cellH - 1, { maxWidth: cellW });
      doc.setTextColor(0);
      fx++;
      if (fx === 2) { fx = 0; fy += cellH + 4; }
    }
  }

  const nome = `Scheda ${consegna ? 'consegna' : 'riconsegna'} ${m.targa} ${dt(s.data).replace(/\//g, '-')}.pdf`;
  doc.save(nome);
}
