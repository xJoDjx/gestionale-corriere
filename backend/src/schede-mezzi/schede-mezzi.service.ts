import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SalvaSchedaMezzoDto } from './schede-mezzi.dto';

const INCLUDE = {
  padroncino: { select: { id: true, ragioneSociale: true } },
  mezzo: { select: { id: true, targa: true, marca: true, modello: true } },
  danni: { orderBy: { ordine: 'asc' as const } },
};

const VISTE: Record<string, string> = { destro: 'Lato destro', sinistro: 'Lato sinistro', alto: "Dall'alto", posteriore: 'Posteriore', anteriore: 'Anteriore' };
const DOTAZIONI: Record<string, string> = {
  libretto: 'Carta di circolazione', assicurazione: 'Tagliando assicurativo', lucchetti: 'Lucchetti idonei', chiavi: 'Chiavi',
  chiaviScorta: 'Chiavi di scorta', triangolo: 'Triangolo', giubbotto: 'Giubbotto', ruotaScorta: 'Ruota di scorta / kit',
  cric: 'Cric', cartaCarburante: 'Carta carburante', cavoRicarica: 'Cavo di ricarica',
};
const LIVELLI: Record<number, string> = { 0: 'Vuoto', 25: '1/4', 50: '1/2', 75: '3/4', 100: 'Pieno' };
const PULIZIA: Record<string, string> = { BUONO: 'Buono', MEDIO: 'Medio', PESSIMO: 'Pessimo' };
const PNEUMATICI: Record<string, string> = { BUONI: 'Buoni', MEDI: 'Stato medio', DA_SOSTITUIRE: 'Usurati da sostituire' };
const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

/**
 * Versione leggibile della scheda per lo storico modifiche: solo testi, così il confronto
 * prima/dopo mostra cosa è cambiato davvero (i danni vengono ricreati a ogni salvataggio
 * e i loro id cambierebbero sempre). Le foto collegate ai punti non contano come modifica.
 */
function riepilogo(s: any) {
  const riconsegna = s.tipo === 'RICONSEGNA';
  const danni: any[] = s.danni ?? [];
  const franchigie = danni.reduce((t, d) => t + (!d.preesistente && d.franchigia != null ? Number(d.franchigia) : 0), 0);
  const dot = (s.dotazioni ?? {}) as Record<string, boolean>;
  return {
    scheda: riconsegna ? 'Riconsegna' : 'Consegna',
    targa: s.mezzo?.targa ?? null,
    data: s.data instanceof Date ? s.data.toISOString() : s.data,
    padroncinoNome: s.padroncino?.ragioneSociale ?? null,
    autista: s.autista ?? null,
    km: s.km ?? null,
    carburante: s.carburante != null ? (LIVELLI[s.carburante] ?? `${s.carburante}%`) : null,
    pulizia: s.pulizia ? PULIZIA[s.pulizia] ?? s.pulizia : null,
    pneumatici: s.pneumatici ? PNEUMATICI[s.pneumatici] ?? s.pneumatici : null,
    nLucchetti: s.nLucchetti ?? null,
    dotazioni: Object.keys(dot).filter((k) => dot[k]).map((k) => DOTAZIONI[k] ?? k).join(', ') || null,
    nDanni: danni.length,
    danni: danni.length
      ? danni.map((d, i) => {
          const n = d.vista ? `${i + 1}. ${VISTE[d.vista] ?? d.vista}` : `– ${d.zona}`;
          const stato = !riconsegna ? '' : d.preesistente ? ' (c\'era già)' : d.franchigia != null ? ` (nuovo, franchigia ${eur(Number(d.franchigia))})` : ' (nuovo)';
          return `${n}: ${d.descrizione || 'senza nota'}${stato}`;
        }).join(' · ')
      : null,
    franchigie: riconsegna && franchigie > 0 ? eur(franchigie) : null,
    note: s.note ?? null,
    compilataDa: s.compilataDa ?? null,
  };
}

/** Tipo dei documenti (foto e allegati) collegati a una scheda */
export const ENTITY_SCHEDA = 'scheda_mezzo';

/**
 * Schede automezzo: fotografia dello stato del mezzo alla CONSEGNA al padroncino e alla RICONSEGNA,
 * con danni (nuovi o già presenti), franchigie da addebitare, note e foto.
 * Solo registro: non modifica conteggi né assegnazioni.
 */
@Injectable()
export class SchedeMezziService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async findByMezzo(mezzoId: string) {
    const schede = await this.prisma.schedaMezzo.findMany({
      where: { mezzoId, deletedAt: null },
      include: INCLUDE,
      orderBy: [{ data: 'desc' }, { createdAt: 'desc' }],
    });
    const docs = schede.length
      ? await this.prisma.documento.groupBy({
          by: ['entityId'],
          where: { entityType: ENTITY_SCHEDA, entityId: { in: schede.map((s) => s.id) }, deletedAt: null },
          _count: { _all: true },
        })
      : [];
    const nDoc = new Map(docs.map((d) => [d.entityId, d._count._all]));
    return schede.map((s) => ({ ...s, nAllegati: nDoc.get(s.id) ?? 0 }));
  }

  async findOne(id: string) {
    const s = await this.prisma.schedaMezzo.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
    if (!s) throw new NotFoundException('Scheda non trovata');
    return s;
  }

  private dati(dto: SalvaSchedaMezzoDto) {
    const data = new Date(dto.data);
    if (isNaN(data.getTime())) throw new BadRequestException('Data non valida');
    const danni = (dto.danni ?? [])
      .filter((d) => (d.descrizione ?? '').trim() || d.vista || (d.fotoIds ?? []).length)
      .map((d, i) => ({
        zona: (d.zona ?? '').trim() || 'Altro',
        descrizione: (d.descrizione ?? '').trim(),
        preesistente: !!d.preesistente,
        franchigia: d.franchigia == null || isNaN(Number(d.franchigia)) ? null : Number(d.franchigia),
        vista: d.vista || null,
        x: d.vista && d.x != null ? Math.min(1, Math.max(0, Number(d.x))) : null,
        y: d.vista && d.y != null ? Math.min(1, Math.max(0, Number(d.y))) : null,
        inseritoIl: d.inseritoIl && !isNaN(new Date(d.inseritoIl).getTime()) ? new Date(d.inseritoIl) : new Date(),
        fotoIds: [...new Set((d.fotoIds ?? []).filter((x) => typeof x === 'string' && x))],
        ordine: i,
      }));
    return {
      base: {
        tipo: dto.tipo,
        data,
        padroncinoId: dto.padroncinoId || null,
        autista: dto.autista?.trim() || null,
        km: dto.km ?? null,
        carburante: dto.carburante ?? null,
        dotazioni: (dto.dotazioni ?? undefined) as any,
        pulizia: dto.pulizia || null,
        pneumatici: dto.pneumatici || null,
        nLucchetti: dto.nLucchetti ?? null,
        note: dto.note?.trim() || null,
        compilataDa: dto.compilataDa?.trim() || null,
      },
      danni,
    };
  }

  async create(dto: SalvaSchedaMezzoDto, userId: string) {
    const mezzo = await this.prisma.mezzo.findFirst({ where: { id: dto.mezzoId, deletedAt: null }, select: { id: true } });
    if (!mezzo) throw new NotFoundException('Mezzo non trovato');
    const { base, danni } = this.dati(dto);
    const s = await this.prisma.schedaMezzo.create({
      data: { ...base, mezzoId: dto.mezzoId, danni: { create: danni } },
      include: INCLUDE,
    });
    await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: s.id, azione: 'CREATE', dataDopo: riepilogo(s) as any });
    return s;
  }

  async update(id: string, dto: SalvaSchedaMezzoDto, userId: string) {
    const prima = await this.findOne(id);
    const { base, danni } = this.dati(dto);
    const s = await this.prisma.$transaction(async (tx) => {
      await tx.dannoScheda.deleteMany({ where: { schedaId: id } });
      return tx.schedaMezzo.update({ where: { id }, data: { ...base, danni: { create: danni } }, include: INCLUDE });
    });
    const rPrima = riepilogo(prima), rDopo = riepilogo(s);
    // nessuna modifica visibile (es. solo foto collegate ai punti subito dopo il salvataggio): non serve una voce nello storico
    if (JSON.stringify(rPrima) !== JSON.stringify(rDopo)) {
      await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: id, azione: 'UPDATE', dataPrima: rPrima as any, dataDopo: rDopo as any });
    }
    return s;
  }

  async remove(id: string, userId: string) {
    const prima = await this.findOne(id);
    await this.prisma.schedaMezzo.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: id, azione: 'DELETE', dataPrima: riepilogo(prima) as any });
    return { ok: true };
  }
}
