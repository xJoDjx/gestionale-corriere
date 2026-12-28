import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export const TIPI_SCHEDA = ['CONSEGNA', 'RICONSEGNA'] as const;

export class DannoSchedaDto {
  @IsString() zona!: string;
  @IsString() descrizione!: string;
  @IsOptional() @IsBoolean() preesistente?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber() franchigia?: number | null;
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
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsString() compilataDa?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => DannoSchedaDto) danni?: DannoSchedaDto[];
}
