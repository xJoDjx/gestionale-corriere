import { IsString, IsOptional, IsBoolean, IsNumber, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateCartaEniDto {
  @IsString() numeroCarta: string;
  @IsString() @IsOptional() utilizzatore?: string;
  @IsString() @IsOptional() padroncinoId?: string;
  @IsString() @IsOptional() targaAbituale?: string;
  @IsString() @IsOptional() pin?: string;
  @IsBoolean() @IsOptional() attiva?: boolean;
  @IsString() @IsOptional() note?: string;
}

export class UpdateCartaEniDto {
  @IsString() @IsOptional() utilizzatore?: string;
  @IsString() @IsOptional() padroncinoId?: string;
  @IsString() @IsOptional() targaAbituale?: string;
  /** stringa vuota = cancella il PIN */
  @IsString() @IsOptional() pin?: string;
  @IsBoolean() @IsOptional() attiva?: boolean;
  @IsString() @IsOptional() note?: string;
}

export class AggiornaPrezzoGiornoDto {
  @IsNumber() @Type(() => Number) prezzoUnitario: number;
}

export class UpdateStazioneEniDto {
  @IsString() @IsOptional() localita?: string;
  @IsBoolean() @IsOptional() agevolata?: boolean;
  @IsString() @IsOptional() note?: string;
}

export class CreateStazioneEniDto {
  @IsString() codiceImpianto: string;
  @IsString() @IsOptional() localita?: string;
  @IsBoolean() @IsOptional() agevolata?: boolean;
  @IsString() @IsOptional() note?: string;
}

/** Nuova assegnazione della carta (chi la riceve da una certa data) */
export class AssegnaCartaEniDto {
  @IsString() @IsOptional() utilizzatore?: string;
  @IsString() @IsOptional() padroncinoId?: string;
  @IsString() @IsOptional() targa?: string;
  @IsDateString() dataInizio: string;
  @IsString() @IsOptional() note?: string;
}

/** Correzione di un'assegnazione esistente (nome scritto male, date sbagliate…) */
export class UpdateAssegnazioneCartaEniDto {
  @IsString() @IsOptional() utilizzatore?: string;
  @IsString() @IsOptional() padroncinoId?: string;
  @IsString() @IsOptional() targa?: string;
  @IsString() @IsOptional() note?: string;
  @IsDateString() @IsOptional() dataInizio?: string;
  /** null = ancora in corso */
  @IsOptional() dataFine?: string | null;
}

/** Restituzione: chiude l'assegnazione in corso */
export class RestituisciCartaEniDto {
  @IsDateString() data: string;
}

/** Dismissione della carta (es. fine noleggio del mezzo) */
export class DismettiCartaEniDto {
  @IsDateString() data: string;
  @IsString() @IsOptional() motivo?: string;
}
