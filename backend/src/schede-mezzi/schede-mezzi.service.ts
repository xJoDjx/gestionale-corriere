import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SalvaSchedaMezzoDto } from './schede-mezzi.dto';

const INCLUDE = {
  padroncino: { select: { id: true, ragioneSociale: true } },
  mezzo: { select: { id: true, targa: true, marca: true, modello: true } },
  danni: { orderBy: { ordine: 'asc' as const } },
};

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
    await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: s.id, azione: 'CREATE', dataDopo: s as any });
    return s;
  }

  async update(id: string, dto: SalvaSchedaMezzoDto, userId: string) {
    const prima = await this.findOne(id);
    const { base, danni } = this.dati(dto);
    const s = await this.prisma.$transaction(async (tx) => {
      await tx.dannoScheda.deleteMany({ where: { schedaId: id } });
      return tx.schedaMezzo.update({ where: { id }, data: { ...base, danni: { create: danni } }, include: INCLUDE });
    });
    await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: id, azione: 'UPDATE', dataPrima: prima as any, dataDopo: s as any });
    return s;
  }

  async remove(id: string, userId: string) {
    const prima = await this.findOne(id);
    await this.prisma.schedaMezzo.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId, entityType: 'scheda_mezzo', entityId: id, azione: 'DELETE', dataPrima: prima as any });
    return { ok: true };
  }
}
