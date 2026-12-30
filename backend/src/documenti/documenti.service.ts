import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentoDto, UpdateDocumentoDto } from './documenti.dto';
import * as path from 'path';
import * as fs from 'fs';

@Injectable()
export class DocumentiService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async upload(dto: CreateDocumentoDto, file: Express.Multer.File) {
    const scadenza = dto.scadenza ? new Date(dto.scadenza) : undefined;

    const doc = await this.prisma.documento.create({
      data: {
        entityType: dto.entityType,
        entityId: dto.entityId,
        nome: dto.nome,
        tipo: dto.tipo ?? null,
        filePath: file.path,
        mimeType: file.mimetype,
        dimensione: file.size,
        scadenza: scadenza ?? null,
        note: dto.note ?? null,
      },
    });
    return doc;
  }

  async findByEntity(entityType: string, entityId: string) {
    return this.prisma.documento.findMany({
      where: { entityType, entityId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async contaPerEntita(entityType: string): Promise<Record<string, number>> {
    if (!entityType) return {};
    const g = await this.prisma.documento.groupBy({
      by: ['entityId'],
      where: { entityType, deletedAt: null },
      _count: { _all: true },
    });
    return Object.fromEntries(g.map((x) => [x.entityId, x._count._all]));
  }

  /** Documenti di più entità dello stesso tipo in una chiamata (es. i contratti di tutte le assegnazioni di un mezzo) */
  async findByEntities(entityType: string, ids: string[]) {
    if (!entityType || !ids.length) return [];
    return this.prisma.documento.findMany({
      where: { entityType, entityId: { in: ids }, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Sposta un documento tra il mezzo e una sua assegnazione (es. un contratto caricato nei documenti
   * del mezzo che va collegato all'assegnazione giusta, o viceversa). Solo dentro lo stesso mezzo.
   */
  async sposta(id: string, entityType: string, entityId: string, userId: string) {
    const doc = await this.findOne(id);
    const mezzoDi = async (type: string, eid: string) => {
      if (type === 'mezzo') return eid;
      if (type === 'assegnazione_mezzo') {
        const a = await this.prisma.assegnazioneMezzo.findFirst({ where: { id: eid, deletedAt: null }, select: { mezzoId: true } });
        return a?.mezzoId ?? null;
      }
      return null;
    };
    const da = await mezzoDi(doc.entityType, doc.entityId);
    const a = await mezzoDi(entityType, entityId);
    if (!da || !a) throw new BadRequestException('Si può spostare solo tra il mezzo e le sue assegnazioni');
    if (da !== a) throw new BadRequestException("L'assegnazione è di un altro mezzo");
    const dopo = await this.prisma.documento.update({ where: { id }, data: { entityType, entityId } });
    await this.audit.log({
      userId, entityType: 'documento', entityId: id, azione: 'UPDATE',
      dataPrima: { nome: doc.nome, collegatoA: doc.entityType === 'mezzo' ? 'documenti del mezzo' : 'assegnazione' } as any,
      dataDopo: { nome: dopo.nome, collegatoA: entityType === 'mezzo' ? 'documenti del mezzo' : 'assegnazione' } as any,
    });
    return dopo;
  }

  async findOne(id: string) {
    const doc = await this.prisma.documento.findFirst({
      where: { id, deletedAt: null },
    });
    if (!doc) throw new NotFoundException('Documento non trovato');
    return doc;
  }

  async update(id: string, dto: UpdateDocumentoDto) {
    await this.findOne(id); // verifica esistenza
    return this.prisma.documento.update({
      where: { id },
      data: {
        ...(dto.nome      !== undefined && { nome:     dto.nome }),
        ...(dto.tipo      !== undefined && { tipo:     dto.tipo || null }),
        ...(dto.scadenza  !== undefined && {
          scadenza: dto.scadenza ? new Date(dto.scadenza) : null,
        }),
        ...(dto.note      !== undefined && { note:     dto.note || null }),
      },
    });
  }

  async remove(id: string) {
    const doc = await this.findOne(id);
    // Soft delete
    await this.prisma.documento.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    // Rimuovi file fisico
    if (doc.filePath && fs.existsSync(doc.filePath)) {
      fs.unlinkSync(doc.filePath);
    }
    return { ok: true };
  }

  getFilePath(doc: { filePath: string }) {
    return path.resolve(doc.filePath);
  }
}
