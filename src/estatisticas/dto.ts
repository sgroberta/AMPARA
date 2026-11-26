import { PartialType } from '@nestjs/mapped-types';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const aparar = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim() : value);

export const TIPOS_ESTATISTICA = ['grafico', 'destaque'] as const;
export type TipoEstatistica = (typeof TIPOS_ESTATISTICA)[number];

export class CriarEstatisticaDto {
  @IsIn(TIPOS_ESTATISTICA as unknown as string[], { message: 'Tipo deve ser "grafico" ou "destaque".' })
  tipo!: TipoEstatistica;

  @Transform(aparar)
  @IsString({ message: 'Informe o rótulo.' })
  @IsNotEmpty({ message: 'Informe o rótulo.' })
  @MaxLength(200, { message: 'Rótulo: máximo de 200 caracteres.' })
  rotulo!: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Valor deve ser um número com até 2 casas decimais.' })
  @Min(0, { message: 'Valor não pode ser negativo.' })
  @Max(99999999999, { message: 'Valor grande demais.' })
  valor!: number;

  @IsOptional()
  @Transform(aparar)
  @IsString({ message: 'Unidade inválida.' })
  @MaxLength(10, { message: 'Unidade: máximo de 10 caracteres (ex.: %).' })
  unidade?: string;

  @Transform(aparar)
  @IsString({ message: 'Informe a fonte do dado.' })
  @IsNotEmpty({ message: 'Informe a fonte do dado (a curadoria exige fonte citada).' })
  @MaxLength(500, { message: 'Fonte: máximo de 500 caracteres.' })
  fonte!: string;

  @IsOptional()
  @IsInt({ message: 'Ano inválido.' })
  @Min(1900, { message: 'Ano inválido.' })
  @Max(2100, { message: 'Ano inválido.' })
  ano?: number | null;

  @IsOptional()
  @IsInt({ message: 'Ordem deve ser um número inteiro.' })
  @Min(0, { message: 'Ordem deve ser 0 ou maior.' })
  @Max(100000, { message: 'Ordem grande demais.' })
  ordem?: number;

  @IsOptional()
  @IsBoolean({ message: 'O campo publicado deve ser verdadeiro ou falso.' })
  publicado?: boolean;
}

export class AtualizarEstatisticaDto extends PartialType(CriarEstatisticaDto) {}
