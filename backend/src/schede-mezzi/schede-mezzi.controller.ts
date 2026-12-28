import { Body, Controller, Delete, Get, Module, Param, Post, Put, Query, Req } from '@nestjs/common';
import { SchedeMezziService } from './schede-mezzi.service';
import { SalvaSchedaMezzoDto } from './schede-mezzi.dto';

@Controller('schede-mezzi')
export class SchedeMezziController {
  constructor(private service: SchedeMezziService) {}

  @Get()
  findByMezzo(@Query('mezzoId') mezzoId: string) {
    return this.service.findByMezzo(mezzoId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(@Body() dto: SalvaSchedaMezzoDto, @Req() req: any) {
    return this.service.create(dto, req.user.id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: SalvaSchedaMezzoDto, @Req() req: any) {
    return this.service.update(id, dto, req.user.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.service.remove(id, req.user.id);
  }
}

@Module({ controllers: [SchedeMezziController], providers: [SchedeMezziService] })
export class SchedeMezziModule {}
