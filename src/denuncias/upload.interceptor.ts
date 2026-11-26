import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import multer from 'multer';
import { limiteTotalBytes, MAX_ARQUIVOS, TIPOS_ARQUIVO } from '../config/constantes';

const mb = (bytes: number) => String(Math.round((bytes / 1024 / 1024) * 10) / 10).replace('.', ',');

/**
 * Lê o multipart/form-data do formulário (campos de texto + campo "arquivos").
 * Os arquivos ficam só em memória: não há disco persistente na Vercel e o nome original é descartado.
 */
@Injectable()
export class UploadArquivosInterceptor implements NestInterceptor {
  async intercept(contexto: ExecutionContext, next: CallHandler) {
    const max = limiteTotalBytes();
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: max, files: MAX_ARQUIVOS, fields: 20, fieldSize: 20 * 1024 },
      fileFilter: (_req, file, cb) =>
        TIPOS_ARQUIVO[file.mimetype]
          ? cb(null, true)
          : cb(new BadRequestException('Tipo de arquivo não permitido. Envie imagens (JPG, PNG, WEBP, GIF) ou PDF.')),
    }).array('arquivos', MAX_ARQUIVOS);

    const http = contexto.switchToHttp();
    await new Promise<void>((resolve, reject) => {
      upload(http.getRequest(), http.getResponse(), (err: unknown) => {
        if (!err) return resolve();
        if (err instanceof multer.MulterError) {
          const mensagens: Record<string, string> = {
            LIMIT_FILE_SIZE: `Arquivo muito grande (máximo ${mb(max)} MB no total).`,
            LIMIT_FILE_COUNT: `Envie no máximo ${MAX_ARQUIVOS} arquivos.`,
            LIMIT_UNEXPECTED_FILE: `Envie no máximo ${MAX_ARQUIVOS} arquivos.`,
          };
          return reject(new BadRequestException(mensagens[err.code] || 'Falha no envio dos arquivos.'));
        }
        reject(err);
      });
    });
    return next.handle();
  }
}
