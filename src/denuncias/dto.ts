import { IsIn } from 'class-validator';
import { STATUS } from '../config/constantes';

export class AtualizarStatusDto {
  @IsIn(STATUS as unknown as string[], { message: `Status deve ser um de: ${STATUS.join(', ')}` })
  status!: (typeof STATUS)[number];
}
