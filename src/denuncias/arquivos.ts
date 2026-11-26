export interface ArquivoEnviado {
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Confere se o conteúdo real do arquivo bate com o tipo declarado (assinatura dos primeiros bytes). */
export function conteudoConfere(buf: Buffer, mime: string): boolean {
  const ascii = (de: number, ate: number) => buf.subarray(de, ate).toString('latin1');
  switch (mime) {
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/png':
      return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/gif':
      return ascii(0, 4) === 'GIF8';
    case 'image/webp':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    case 'application/pdf':
      return ascii(0, 4) === '%PDF';
    default:
      return false;
  }
}
