// Disegno del mezzo con le 5 viste (come la scheda cartacea): un clic segna un punto danneggiato.
import { useRef } from 'react';
import type { VistaMezzo } from '../../lib/api';
import { VISTE } from './schedeMezzoCostanti';

export interface PuntoDanno {
  vista?: VistaMezzo | null;
  x?: number | null;
  y?: number | null;
  preesistente: boolean;
  /** foto collegate al punto */
  nFoto?: number;
}

interface Props {
  punti: PuntoDanno[];
  /** in consegna i danni sono "presenti alla consegna" (blu); in riconsegna nuovi (rosso) o già presenti (grigio) */
  riconsegna: boolean;
  selezionato?: number | null;
  onAggiungi?: (vista: VistaMezzo, x: number, y: number) => void;
  onSeleziona?: (i: number) => void;
  onSposta?: (i: number, x: number, y: number) => void;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export default function MappaDanni({ punti, riconsegna, selezionato, onAggiungi, onSeleziona, onSposta }: Props) {
  const drag = useRef<{ i: number; el: HTMLElement; moved: boolean; sx: number; sy: number } | null>(null);
  const sola = !onAggiungi;

  const vista = (k: VistaMezzo) => {
    const v = VISTE.find(x => x.key === k)!;
    return (
      <figure className="vm-view">
        <div
          className={`vm-img${sola ? '' : ' is-edit'}`}
          onClick={e => {
            if (!onAggiungi || drag.current) return;
            if ((e.target as HTMLElement).closest('.vm-pt')) return;
            const r = e.currentTarget.getBoundingClientRect();
            onAggiungi(k, clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
          }}>
          <img src={v.img} alt={`Mezzo visto: ${v.label}`} draggable={false} />
          {punti.map((p, i) => p.vista === k && p.x != null && p.y != null && (
            <button
              key={i} type="button"
              className={`vm-pt ${!riconsegna ? 'is-cons' : p.preesistente ? 'is-gia' : 'is-nuovo'}${selezionato === i ? ' is-sel' : ''}${p.nFoto ? ' has-foto' : ''}`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              aria-label={`Danno ${i + 1}`}
              title={`Danno ${i + 1}${p.nFoto ? ` · ${p.nFoto} foto` : ''}${sola ? '' : ' · trascina per spostarlo'}`}
              onPointerDown={e => {
                if (!onSposta) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { i, el: e.currentTarget.parentElement as HTMLElement, moved: false, sx: e.clientX, sy: e.clientY };
              }}
              onPointerMove={e => {
                const d = drag.current;
                if (!d || !onSposta) return;
                if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
                d.moved = true;
                const r = d.el.getBoundingClientRect();
                onSposta(d.i, clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
              }}
              onPointerUp={() => {
                const d = drag.current;
                if (d && !d.moved) onSeleziona?.(i);
                if (!d) onSeleziona?.(i);
                setTimeout(() => { drag.current = null; }, 0);
              }}>
              {i + 1}
            </button>
          ))}
        </div>
        <figcaption>{v.label}</figcaption>
      </figure>
    );
  };

  return (
    <div className="vm">
      <div className="vm-col" style={{ flex: '1 1 0' }}>{vista('destro')}{vista('sinistro')}</div>
      <div className="vm-col" style={{ flex: '0.444 1 0' }}>{vista('alto')}</div>
      <div className="vm-col" style={{ flex: '0.424 1 0' }}>{vista('posteriore')}{vista('anteriore')}</div>
    </div>
  );
}
