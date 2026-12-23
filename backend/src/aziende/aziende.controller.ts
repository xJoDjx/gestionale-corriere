import { Body, Controller, Delete, Get, Param, Post, Put, Req, BadRequestException, NotFoundException, Injectable, Module } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export class AziendaDto {
  @IsString() @IsOptional() ragioneSociale?: string;
  @IsString() @IsOptional() partitaIva?: string;
}

/** Aziende del gruppo a cui sono intestati i mezzi (proprietarie o firmatarie del noleggio). */
@Injectable()
export class AziendeService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  list() {
    return this.prisma.aziendaGruppo.findMany({
      where: { deletedAt: null },
      orderBy: { ragioneSociale: 'asc' },
      include: { _count: { select: { mezzi: { where: { deletedAt: null } } } } },
    });
  }

  async create(dto: AziendaDto, userId: string) {
    if (!dto.ragioneSociale?.trim()) throw new BadRequestException('La ragione sociale è obbligatoria');
    const a = await this.prisma.aziendaGruppo.create({ data: { ragioneSociale: dto.ragioneSociale.trim(), partitaIva: dto.partitaIva?.trim() || null } });
    await this.audit.log({ userId, entityType: 'azienda_gruppo', entityId: a.id, azione: 'CREATE', dataDopo: a as any });
    return a;
  }

  async update(id: string, dto: AziendaDto, userId: string) {
    const prima = await this.prisma.aziendaGruppo.findFirst({ where: { id, deletedAt: null } });
    if (!prima) throw new NotFoundException('Azienda non trovata');
    if (dto.ragioneSociale !== undefined && !dto.ragioneSociale.trim()) throw new BadRequestException('La ragione sociale è obbligatoria');
    const dopo = await this.prisma.aziendaGruppo.update({
      where: { id },
      data: {
        ...(dto.ragioneSociale !== undefined && { ragioneSociale: dto.ragioneSociale.trim() }),
        ...(dto.partitaIva !== undefined && { partitaIva: dto.partitaIva.trim() || null }),
      },
    });
    await this.audit.log({ userId, entityType: 'azienda_gruppo', entityId: id, azione: 'UPDATE', dataPrima: prima as any, dataDopo: dopo as any });
    return dopo;
  }

  async remove(id: string, userId: string) {
    const prima = await this.prisma.aziendaGruppo.findFirst({ where: { id, deletedAt: null } });
    if (!prima) throw new NotFoundException('Azienda non trovata');
    const n = await this.prisma.mezzo.count({ where: { aziendaId: id, deletedAt: null } });
    if (n > 0) throw new BadRequestException(`Non si può eliminare: ${n} mezzi sono intestati a questa azienda`);
    await this.prisma.aziendaGruppo.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId, entityType: 'azienda_gruppo', entityId: id, azione: 'DELETE', dataPrima: prima as any });
    return { deleted: true };
  }
}

@Controller('aziende')
export class AziendeController {
  constructor(private service: AziendeService) {}
  @Get() list() { return this.service.list(); }
  @Post() create(@Body() dto: AziendaDto, @Req() req: any) { return this.service.create(dto, req.user.id); }
  @Put(':id') update(@Param('id') id: string, @Body() dto: AziendaDto, @Req() req: any) { return this.service.update(id, dto, req.user.id); }
  @Delete(':id') remove(@Param('id') id: string, @Req() req: any) { return this.service.remove(id, req.user.id); }
}

@Module({ controllers: [AziendeController], providers: [AziendeService] })
export class AziendeModule {}
