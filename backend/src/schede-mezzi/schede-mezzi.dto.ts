import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export const TIPI_SCHEDA = ['CONSEGNA', 'RICONSEGNA'] as const;
export const VISTE = ['destro', 'sinistro', 'alto', 'posteriore', 'anteriore'] as const;

export class DannoSchedaDto {
  @IsString() zona!: string;
  @IsString() descrizione!: string;
  @IsOptional() @IsBoolean() preesistente?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber() franchigia?: number | null;
  @IsOptional() @IsIn(VISTE as any) vista?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber() x?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() y?: number | null;
  /** data e ora in cui il danno è stato segnato (resta quella originale quando si modifica la scheda) */
  @IsOptional() @IsString() inseritoIl?: string | null;
  /** id dei documenti (foto) di questo punto */
  @IsOptional() @IsArray() @IsString({ each: true }) fotoIds?: string[];
}

export class SalvaSchedaMezzoDto {
  @IsString() mezzoId!: string;
  @IsIn(TIPI_SCHEDA as any) tipo!: string;
  @IsString() data!: string;
  @IsOptional() @IsString() padroncinoId?: string | null;
  @IsOptional() @IsString() autista?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() km?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() carburante?: number | null;
  @IsOptional() @IsObject() dotazioni?: Record<string, boolean> | null;
  @IsOptional() @IsIn(['BUONO', 'MEDIO', 'PESSIMO']) pulizia?: string | null;
  @IsOptional() @IsIn(['BUONI', 'MEDI', 'DA_SOSTITUIRE']) pneumatici?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() nLucchetti?: number | null;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsString() compilataDa?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => DannoSchedaDto) danni?: DannoSchedaDto[];
}
