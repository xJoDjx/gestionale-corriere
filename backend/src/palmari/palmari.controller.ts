import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, Req,
  UseInterceptors, UploadedFile, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { PalmariService } from './palmari.service';
import { CreatePalmareDto, UpdatePalmareDto, CreateAssegnazionePalmareDto } from './palmari.dto';

@Controller('palmari')
export class PalmariController {
  constructor(private service: PalmariService) {}

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('stato') stato?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll({
      search,
      stato,
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 50,
    });
  }

  @Get('stats')
  getStats() {
    return this.service.getStats();
  }

  @Post('importa-excel')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async importaExcel(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('File obbligatorio');
    const ext = file.originalname.toLowerCase();
    if (!ext.endsWith('.xlsx') && !ext.endsWith('.xls')) {
      throw new BadRequestException('Formato non supportato. Usa .xlsx o .xls');
    }
    return this.service.importaExcel(file.buffer);
  }

  /** Dismissione in blocco: chiude le assegnazioni alla data indicata e porta a DISMESSO */
  @Post('dismetti')
  dismetti(@Body() body: any, @Req() req: any) {
    return this.service.dismettiInBlocco(body, req.user.id);
  }

  /** Import lista fornitore: anteprima (nessuna scrittura) */
  @Post('import/anteprima')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async anteprimaImport(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('File obbligatorio');
    const n = file.originalname.toLowerCase();
    if (!/\.(xlsx|xls|csv)$/.test(n)) throw new BadRequestException('Formato non supportato. Usa .xlsx, .xls o .csv');
    return this.service.anteprimaImport(file.buffer);
  }

  /** Import lista fornitore: conferma (crea, completa, assegna) */
  @Post('import/conferma')
  confermaImport(@Body() body: any, @Req() req: any) {
    return this.service.confermaImport(body, req.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(@Body() dto: CreatePalmareDto, @Req() req: any) {
    return this.service.create(dto, req.user.id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePalmareDto, @Req() req: any) {
    return this.service.update(id, dto, req.user.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.service.remove(id, req.user.id);
  }

  @Post(':id/assegnazioni')
  createAssegnazione(
    @Param('id') id: string,
    @Body() dto: CreateAssegnazionePalmareDto,
    @Req() req: any,
  ) {
    return this.service.createAssegnazione(id, dto, req.user.id);
  }

  @Put('assegnazioni/:assegnazioneId/chiudi')
  chiudiAssegnazione(
    @Param('assegnazioneId') id: string,
    @Body() body: { dataFine?: string },
    @Req() req: any,
  ) {
    return this.service.chiudiAssegnazione(id, req.user.id, body?.dataFine);
  }

  @Put('assegnazioni/:assegnazioneId/date')
  correggiDateAssegnazione(
    @Param('assegnazioneId') id: string,
    @Body() body: { dataInizio?: string; dataFine?: string | null },
    @Req() req: any,
  ) {
    return this.service.correggiDateAssegnazione(id, req.user.id, body);
  }
}
