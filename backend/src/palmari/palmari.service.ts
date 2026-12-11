import { correggiDateAssegnazione } from '../common/correggi-date-assegnazione.util';
import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { resolveDataFineAssegnazione } from '../common/data-fine-assegnazione.util';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreatePalmareDto, UpdatePalmareDto, CreateAssegnazionePalmareDto } from './palmari.dto';
import { leggiFileImport, abbinaPadroncino } from './palmari-import';

@Injectable()
export class PalmariService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async findAll(query?: { search?: string; stato?: string; page?: number; limit?: number }) {
    const { search, stato, page = 1, limit = 50 } = query || {};

    const where: any = {
      deletedAt: null,
      ...(stato && stato !== 'TUTTI' && { stato }),
      ...(search && {
        OR: [
          { codice: { contains: search, mode: 'insensitive' } },
          { marca: { contains: search, mode: 'insensitive' } },
          { modello: { contains: search, mode: 'insensitive' } },
          { imei: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.palmare.findMany({
        where,
        include: {
          assegnazioni: {
            where: { deletedAt: null },
            include: { padroncino: { select: { id: true, ragioneSociale: true } } },
            orderBy: { dataInizio: 'desc' },
          },
          // tags e documenti rimossi: relazioni polimorfiche eliminate dallo schema
        },
        orderBy: { codice: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.palmare.count({ where }),
    ]);

    const mappedData = data.map((p) => ({
      ...p,
      assegnazioni: p.assegnazioni.map((a) => ({
        id: a.id,
        padroncinoId: a.padroncinoId,
        ragioneSociale: a.padroncino.ragioneSociale,
        dataInizio: a.dataInizio,
        dataFine: a.dataFine,
      })),
    }));

    return { data: mappedData, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getStats() {
    const [totali, disponibili, assegnati, guasti, rateAttive] = await Promise.all([
      this.prisma.palmare.count({ where: { deletedAt: null } }),
      this.prisma.palmare.count({ where: { deletedAt: null, stato: 'DISPONIBILE' } }),
      this.prisma.palmare.count({ where: { deletedAt: null, stato: 'ASSEGNATO' } }),
      this.prisma.palmare.count({ where: { deletedAt: null, stato: 'GUASTO' } }),
      this.prisma.palmare.aggregate({
        where: { deletedAt: null, stato: 'ASSEGNATO' },
        _sum: { tariffaMensile: true },
      }),
    ]);

    return {
      totali,
      disponibili,
      assegnati,
      guasti,
      // tariffaMensile contiene la tariffa GIORNALIERA: la portiamo a mese con i giorni del mese corrente
      entrateMensili: +(Number(rateAttive._sum.tariffaMensile ?? 0) *
        new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()).toFixed(2),
    };
  }

  async findOne(id: string) {
    const palmare = await this.prisma.palmare.findFirst({
      where: { id, deletedAt: null },
      include: {
        assegnazioni: {
          where: { deletedAt: null },
          include: { padroncino: { select: { id: true, ragioneSociale: true } } },
          orderBy: { dataInizio: 'desc' },
        },
        // documenti e tags rimossi: relazioni polimorfiche eliminate dallo schema
      },
    });
    if (!palmare) throw new NotFoundException('Palmare non trovato');

    return {
      ...palmare,
      assegnazioni: palmare.assegnazioni.map((a) => ({
        id: a.id,
        padroncinoId: a.padroncinoId,
        ragioneSociale: a.padroncino.ragioneSociale,
        dataInizio: a.dataInizio,
        dataFine: a.dataFine,
      })),
    };
  }

  // ─── IMPORTA EXCEL ──────────────────────────────────
  // Colonne (0-indexed): A=padroncino, B=modello, C=seriale/imei, D=codice, E=tariffa, F=dataAssegnazione
  async importaExcel(buffer: Buffer) {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const risultati: { creati: number; saltati: number; errori: string[] } = {
      creati: 0, saltati: 0, errori: [],
    };

    const parseNum = (val: any): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = parseFloat(String(val).replace(',', '.').replace(/[^\d.-]/g, ''));
      return isNaN(n) ? null : n;
    };

    const parseDate = (val: any): Date | null => {
      if (!val) return null;
      if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
      const s = String(val).trim();
      if (!s || s === 'null') return null;
      const itMatch = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
      if (itMatch) return new Date(`${itMatch[3]}-${itMatch[2].padStart(2, '0')}-${itMatch[1].padStart(2, '0')}T00:00:00.000Z`);
      const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (isoMatch) return new Date(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T00:00:00.000Z`);
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : d;
    };

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;

      const rows: any[][] = XLSX.utils.sheet_to_json(ws, {
        header: 1, defval: null, raw: false, dateNF: 'yyyy-mm-dd',
      });

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;

        // Col C (2) = Seriale → codice (chiave univoca)
        // Col D (3) = Codice Associato
        const codiceRaw = row[2]; // col C
        if (!codiceRaw || String(codiceRaw).trim() === '') continue;

        const codice = String(codiceRaw).trim().toUpperCase();

        try {
          const exists = await this.prisma.palmare.findFirst({
            where: { codice, deletedAt: null },
          });
          if (exists) { risultati.saltati++; continue; }

          const modello          = row[1] ? String(row[1]).trim() || null : null;
          const codiceAssociato  = row[3] ? String(row[3]).trim() || null : null; // col D
          const tariffaMensile   = parseNum(row[4]);
          const dataAssegnazione = parseDate(row[5]);
          const padroncinoRaw    = row[0] ? String(row[0]).trim() : null;

          const palmare = await this.prisma.palmare.create({
            data: {
              codice,
              ...(modello && { modello }),
              ...(codiceAssociato && { codiceAssociato }),
              ...(tariffaMensile !== null && { tariffaMensile }),
            },
          });
          risultati.creati++;

          if (padroncinoRaw) {
            try {
              const padroncino = await this.prisma.padroncino.findFirst({
                where: { ragioneSociale: { contains: padroncinoRaw, mode: 'insensitive' }, deletedAt: null },
              });
              if (padroncino) {
                // Se data mancante usa oggi
                const dataInizio = dataAssegnazione ?? new Date();
                await this.prisma.assegnazionePalmare.create({
                  data: { palmareId: palmare.id, padroncinoId: padroncino.id, dataInizio },
                });
                await this.prisma.palmare.update({
                  where: { id: palmare.id }, data: { stato: 'ASSEGNATO' },
                });
              } else {
                risultati.errori.push(`Codice ${codice}: padroncino "${padroncinoRaw}" non trovato`);
              }
            } catch (assErr: any) {
              risultati.errori.push(`Codice ${codice}: errore assegnazione - ${assErr.message}`);
            }
          }
        } catch (err: any) {
          risultati.errori.push(`Codice ${codice}: ${err.message}`);
        }
      }
    }

    return risultati;
  }

  /** Ultimo giorno già coperto da un'assegnazione del palmare (inizio dell'attiva, o fine più recente). */
  private async ultimoGiornoOccupato(palmareId: string): Promise<Date | null> {
    const ass = await this.prisma.assegnazionePalmare.findMany({ where: { palmareId, deletedAt: null } });
    let max: Date | null = null;
    for (const a of ass) {
      const d = a.dataFine ? new Date(a.dataFine) : new Date(a.dataInizio);
      if (!max || d > max) max = d;
    }
    return max;
  }

  // ─── Dismissione in blocco (es. palmari restituiti al fornitore) ──────────
  /** Chiude le assegnazioni attive alla data indicata e porta i palmari a DISMESSO. */
  async dismettiInBlocco(body: { ids: string[]; data: string }, userId: string) {
    if (!Array.isArray(body?.ids) || !body.ids.length) throw new BadRequestException('Nessun palmare selezionato');
    if (!body.data || isNaN(new Date(body.data).getTime())) throw new BadRequestException('Data di restituzione non valida');
    const esiti: { id: string; codice: string; esito: string; errore?: string }[] = [];
    let dismessi = 0, assegnazioniChiuse = 0;
    for (const id of body.ids) {
      const p = await this.prisma.palmare.findFirst({
        where: { id, deletedAt: null },
        include: { assegnazioni: { where: { deletedAt: null, dataFine: null } } },
      });
      if (!p) { esiti.push({ id, codice: id, esito: 'errore', errore: 'Palmare non trovato' }); continue; }
      try {
        for (const a of p.assegnazioni) {
          await this.chiudiAssegnazione(a.id, userId, body.data);
          assegnazioniChiuse++;
        }
        if (p.stato !== 'DISMESSO') {
          const dopo = await this.prisma.palmare.update({ where: { id }, data: { stato: 'DISMESSO' } });
          await this.audit.log({ userId, entityType: 'palmare', entityId: id, azione: 'UPDATE', dataPrima: p as any, dataDopo: dopo as any });
        }
        dismessi++;
        esiti.push({ id, codice: p.codice, esito: p.assegnazioni.length ? 'assegnazione chiusa, dismesso' : 'dismesso' });
      } catch (e: any) {
        esiti.push({ id, codice: p.codice, esito: 'errore', errore: e?.message ?? String(e) });
      }
    }
    return { dismessi, assegnazioniChiuse, errori: esiti.filter((e) => e.esito === 'errore').length, esiti };
  }

  // ─── Import massivo da lista fornitore (anteprima + conferma) ──────────────
  private async trovaPerAsset(asset: string, imei: string | null) {
    const a = asset.trim().toUpperCase();
    const codici = [a, `ITCS_${a}`];
    const byCodice = await this.prisma.palmare.findFirst({
      where: { deletedAt: null, codice: { in: codici } },
      include: { assegnazioni: { where: { deletedAt: null, dataFine: null }, include: { padroncino: { select: { id: true, ragioneSociale: true } } } } },
    });
    if (byCodice || !imei) return byCodice;
    return this.prisma.palmare.findFirst({
      where: { deletedAt: null, imei },
      include: { assegnazioni: { where: { deletedAt: null, dataFine: null }, include: { padroncino: { select: { id: true, ragioneSociale: true } } } } },
    });
  }

  async anteprimaImport(buffer: Buffer) {
    const righe = leggiFileImport(buffer);
    const padroncini = await this.prisma.padroncino.findMany({
      where: { deletedAt: null }, select: { id: true, ragioneSociale: true }, orderBy: { ragioneSociale: 'asc' },
    });
    // tariffa proposta per i nuovi = la più usata tra i palmari esistenti
    const tariffe = await this.prisma.palmare.groupBy({
      by: ['tariffaMensile'], where: { deletedAt: null, tariffaMensile: { not: null } }, _count: { _all: true },
    });
    tariffe.sort((a, b) => b._count._all - a._count._all);
    const out: any[] = [];
    for (const r of righe) {
      const p = await this.trovaPerAsset(r.asset, r.imei);
      const att = p?.assegnazioni?.[0];
      out.push({
        ...r,
        padroncinoId: abbinaPadroncino(r.pda, padroncini),
        palmare: p ? {
          id: p.id, codice: p.codice, stato: p.stato, imei: p.imei, modello: p.modello, codiceAssociato: p.codiceAssociato,
          assegnatoA: att ? { id: att.padroncino.id, ragioneSociale: att.padroncino.ragioneSociale, dataInizio: att.dataInizio } : null,
        } : null,
      });
    }
    return { righe: out, padroncini, tariffaSuggerita: tariffe[0]?.tariffaMensile != null ? Number(tariffe[0].tariffaMensile) : null };
  }

  async confermaImport(body: {
    righe: { asset: string; modello?: string | null; imei?: string | null; autista?: string | null; padroncinoId?: string | null; dataInizio?: string | null }[];
    tariffaMensile?: number | null;
  }, userId: string) {
    const esiti: { asset: string; esito: string; errore?: string }[] = [];
    let creati = 0, aggiornati = 0, assegnati = 0, invariati = 0;
    for (const r of body.righe ?? []) {
      const asset = String(r.asset ?? '').trim();
      if (!asset) continue;
      try {
        let p = await this.trovaPerAsset(asset, r.imei ?? null);
        const azioni: string[] = [];
        if (!p) {
          const creato = await this.create({
            codice: `ITCS_${asset.toUpperCase()}`,
            ...(r.modello ? { modello: r.modello } : {}),
            ...(r.imei ? { imei: r.imei } : {}),
            ...(r.autista ? { codiceAssociato: r.autista } : {}),
            ...(body.tariffaMensile != null ? { tariffaMensile: body.tariffaMensile } : {}),
          } as any, userId);
          creati++; azioni.push('creato');
          p = await this.trovaPerAsset(asset, null);
        } else {
          // completa i dati mancanti, senza sovrascrivere quelli già inseriti
          const upd: any = {};
          if (r.imei && !p.imei) upd.imei = r.imei;
          if (r.modello && !p.modello) upd.modello = r.modello;
          if (r.autista && r.autista !== p.codiceAssociato) upd.codiceAssociato = r.autista;
          if (Object.keys(upd).length) { await this.update(p.id, upd, userId); aggiornati++; azioni.push('dati completati'); }
        }
        const att = p!.assegnazioni?.[0];
        if (r.padroncinoId) {
          if (att && att.padroncinoId === r.padroncinoId) {
            azioni.push('già assegnato');
          } else {
            let data = r.dataInizio || new Date().toISOString().slice(0, 10);
            // Mai prima dell'ultima assegnazione del palmare (es. "FORNITO IL" vecchio su un palmare riattivato)
            const ultimo = await this.ultimoGiornoOccupato(p!.id);
            if (ultimo && data < ultimo.toISOString().slice(0, 10)) { data = ultimo.toISOString().slice(0, 10); azioni.push(`inizio spostato al ${ultimo.toLocaleDateString('it-IT')}`); }
            await this.createAssegnazione(p!.id, { padroncinoId: r.padroncinoId, dataInizio: data }, userId);
            assegnati++; azioni.push(att ? 'riassegnato' : 'assegnato');
          }
        }
        if (!azioni.length) { invariati++; azioni.push('nessuna modifica'); }
        esiti.push({ asset, esito: azioni.join(', ') });
      } catch (e: any) {
        esiti.push({ asset, esito: 'errore', errore: e?.message ?? String(e) });
      }
    }
    return { creati, aggiornati, assegnati, invariati, errori: esiti.filter((e) => e.esito === 'errore').length, esiti };
  }

  async create(dto: CreatePalmareDto, userId: string) {
    const exists = await this.prisma.palmare.findUnique({ where: { codice: dto.codice } });
    if (exists) throw new ConflictException('Codice palmare già esistente');

    const palmare = await this.prisma.palmare.create({ data: dto as any });
    await this.audit.log({
      userId, entityType: 'palmare', entityId: palmare.id,
      azione: 'CREATE', dataDopo: palmare as any,
    });
    return palmare;
  }

  async update(id: string, dto: UpdatePalmareDto, userId: string) {
    const existing = await this.prisma.palmare.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException('Palmare non trovato');
    const palmare = await this.prisma.palmare.update({ where: { id }, data: dto as any });
    await this.audit.log({
      userId, entityType: 'palmare', entityId: id,
      azione: 'UPDATE', dataPrima: existing as any, dataDopo: palmare as any,
    });
    return palmare;
  }

  async remove(id: string, userId: string) {
    await this.findOne(id);
    await this.prisma.palmare.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId, entityType: 'palmare', entityId: id, azione: 'DELETE' });
    return { deleted: true };
  }

  async createAssegnazione(palmareId: string, dto: CreateAssegnazionePalmareDto, userId: string) {
    const palmareInfo = await this.findOne(palmareId);

    // La nuova assegnazione non può iniziare prima dell'ultima (attiva o chiusa) dello stesso palmare:
    // creerebbe periodi sovrapposti, cioè giorni addebitati due volte.
    const inizioNuova = new Date(dto.dataInizio);
    if (isNaN(inizioNuova.getTime())) throw new BadRequestException('Data di inizio non valida');
    const ultimo = await this.ultimoGiornoOccupato(palmareId);
    const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (ultimo && day(inizioNuova) < day(ultimo)) {
      throw new BadRequestException(
        `La nuova assegnazione non può iniziare prima del ${ultimo.toLocaleDateString('it-IT')}: il palmare risulta già assegnato fino a quella data`,
      );
    }

    // Chiudi assegnazione attiva
    const attiva = await this.prisma.assegnazionePalmare.findFirst({
      where: { palmareId, deletedAt: null, dataFine: null },
      include: { padroncino: { select: { ragioneSociale: true } } },
    });
    if (attiva) {
      await this.prisma.assegnazionePalmare.update({
        where: { id: attiva.id },
        data: { dataFine: new Date(dto.dataInizio) },
      });
      // Logga la chiusura implicita (riassegnazione), altrimenti sparisce dallo storico
      await this.audit.log({
        userId, entityType: 'assegnazione_palmare', entityId: attiva.id,
        azione: 'CHIUDI_ASSEGNAZIONE',
        dataDopo: { codicePalmare: palmareInfo.codice, ragioneSociale: attiva.padroncino?.ragioneSociale } as any,
      });
    }

    // Aggiorna stato palmare → ASSEGNATO
    await this.prisma.palmare.update({ where: { id: palmareId }, data: { stato: 'ASSEGNATO' } });

    const assegnazione = await this.prisma.assegnazionePalmare.create({
      data: {
        palmareId,
        padroncinoId: dto.padroncinoId,
        dataInizio: new Date(dto.dataInizio),
        dataFine: dto.dataFine ? new Date(dto.dataFine) : undefined,
      },
      include: { padroncino: { select: { ragioneSociale: true } } },
    });

    await this.audit.log({
      userId, entityType: 'assegnazione_palmare', entityId: assegnazione.id,
      azione: 'ASSEGNA',
      dataDopo: { codicePalmare: palmareInfo.codice, padroncinoId: dto.padroncinoId, ragioneSociale: assegnazione.padroncino.ragioneSociale } as any,
    });

    return {
      ...assegnazione,
      ragioneSociale: assegnazione.padroncino.ragioneSociale,
    };
  }

  async chiudiAssegnazione(assegnazioneId: string, userId: string, dataFineStr?: string) {
    const ass = await this.prisma.assegnazionePalmare.findFirst({
      where: { id: assegnazioneId, deletedAt: null },
      include: {
        palmare: { select: { id: true, codice: true } },
        padroncino: { select: { ragioneSociale: true } },
      },
    });
    if (!ass) throw new NotFoundException('Assegnazione non trovata');

    const dataFine = resolveDataFineAssegnazione(dataFineStr, ass.dataInizio);

    await this.prisma.assegnazionePalmare.update({
      where: { id: assegnazioneId },
      data: { dataFine },
    });

    // Aggiorna stato palmare → DISPONIBILE (se nessuna altra assegnazione attiva)
    const altre = await this.prisma.assegnazionePalmare.count({
      where: { palmareId: ass.palmare.id, deletedAt: null, dataFine: null, id: { not: assegnazioneId } },
    });
    if (altre === 0) {
      await this.prisma.palmare.update({ where: { id: ass.palmare.id }, data: { stato: 'DISPONIBILE' } });
    }

    await this.audit.log({
      userId, entityType: 'assegnazione_palmare', entityId: assegnazioneId,
      azione: 'CHIUDI_ASSEGNAZIONE',
      dataDopo: { codicePalmare: ass.palmare.codice, ragioneSociale: ass.padroncino?.ragioneSociale, dataInizio: ass.dataInizio, dataFine } as any,
    });

    return { closed: true };
  }

  /** Corregge le date di un'assegnazione (es. anno sbagliato) senza chiuderla. */
  async correggiDateAssegnazione(assegnazioneId: string, userId: string, body: { dataInizio?: string; dataFine?: string | null }) {
    const r = await correggiDateAssegnazione({
      delegate: this.prisma.assegnazionePalmare, chiave: 'palmareId', id: assegnazioneId,
      dataInizio: body?.dataInizio, dataFine: body?.dataFine,
    });
    await this.audit.log({
      userId, entityType: 'assegnazione_palmare', entityId: assegnazioneId, azione: 'UPDATE',
      dataPrima: r.prima as any, dataDopo: r.dopo as any,
    });
    return r.dopo;
  }
}
