import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import type { MediaCategory } from '@prisma/client';

interface CategoryPolicy {
  maxBytes: number;
  allowedMimeTypes: ReadonlyArray<string>;
  allowedExtensions: ReadonlyArray<string>;
}

const MB = 1024 * 1024;

const MEDIA_POLICIES: Record<MediaCategory, CategoryPolicy> = {
  product: {
    maxBytes: 5 * MB,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp']
  },
  delivery_proof: {
    maxBytes: 8 * MB,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp']
  },
  whatsapp: {
    maxBytes: 15 * MB,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'audio/ogg',
      'audio/mpeg',
      'audio/mp4',
      'application/pdf'
    ],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.ogg', '.mp3', '.m4a', '.pdf']
  },
  expense: {
    maxBytes: 8 * MB,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf']
  },
  import_file: {
    maxBytes: 10 * MB,
    allowedMimeTypes: [
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ],
    allowedExtensions: ['.csv', '.xlsx']
  },
  export_file: {
    maxBytes: 25 * MB,
    allowedMimeTypes: [
      'text/csv',
      'application/json',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ],
    allowedExtensions: ['.csv', '.json', '.pdf', '.xlsx']
  }
};

export interface ValidatableUploadFile {
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Validation stricte des fichiers avant écriture dans S3 (US-01.03, Doc 08 §4.4) :
 * liste blanche MIME, extension, taille maximale par catégorie et octets magiques.
 */
@Injectable()
export class MediaValidationService {
  validate(category: MediaCategory, file: ValidatableUploadFile): void {
    const policy = MEDIA_POLICIES[category];
    if (!policy) {
      throw new BadRequestException({
        code: 'MEDIA_CATEGORY_INVALID',
        message: 'Catégorie de média non prise en charge.'
      });
    }

    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'MEDIA_EMPTY_FILE',
        message: 'Le fichier envoyé est vide.'
      });
    }

    if (file.buffer.length > policy.maxBytes) {
      throw new PayloadTooLargeException({
        code: 'MEDIA_FILE_TOO_LARGE',
        message: `La taille du fichier dépasse la limite autorisée (${Math.round(policy.maxBytes / MB)} Mo).`
      });
    }

    const normalizedMime = file.mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
    if (!policy.allowedMimeTypes.includes(normalizedMime)) {
      throw new BadRequestException({
        code: 'MEDIA_MIME_NOT_ALLOWED',
        message: `Type MIME non autorisé pour la catégorie ${category}.`
      });
    }

    const extMatch = /\.([a-z0-9]+)$/i.exec(file.originalFilename.trim());
    const ext = extMatch ? `.${extMatch[1]?.toLowerCase()}` : '';
    if (!ext || !policy.allowedExtensions.includes(ext)) {
      throw new BadRequestException({
        code: 'MEDIA_EXTENSION_NOT_ALLOWED',
        message: `Extension de fichier non autorisée pour la catégorie ${category}.`
      });
    }

    if (!this.matchesMagicBytes(normalizedMime, file.buffer)) {
      throw new BadRequestException({
        code: 'MEDIA_CONTENT_MISMATCH',
        message: 'Le contenu binaire du fichier ne correspond pas au type MIME déclaré.'
      });
    }
  }

  private matchesMagicBytes(mimeType: string, buf: Buffer): boolean {
    switch (mimeType) {
      case 'image/jpeg':
        return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      case 'image/png':
        return (
          buf.length >= 8 &&
          buf[0] === 0x89 &&
          buf[1] === 0x50 &&
          buf[2] === 0x4e &&
          buf[3] === 0x47 &&
          buf[4] === 0x0d &&
          buf[5] === 0x0a &&
          buf[6] === 0x1a &&
          buf[7] === 0x0a
        );
      case 'image/webp':
        return (
          buf.length >= 12 &&
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case 'application/pdf':
        return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
      case 'audio/ogg':
        return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS';
      case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
        return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b;
      case 'audio/mpeg':
        return (
          buf.length >= 3 &&
          (buf.subarray(0, 3).toString('ascii') === 'ID3' ||
            (buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0))
        );
      case 'audio/mp4':
        return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
      case 'text/csv':
      case 'application/json':
        return !buf.includes(0x00);
      default:
        return false;
    }
  }
}
