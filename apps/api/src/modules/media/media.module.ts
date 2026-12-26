import { Module } from '@nestjs/common';
import type { ApiConfig } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { MediaController } from './media.controller';
import {
  MEDIA_STORAGE_ADAPTER_TOKEN,
  MediaStorageAdapter
} from './media-storage.adapter';
import { MediaService } from './media.service';
import { MediaValidationService } from './media-validation.service';
import {
  InMemoryMediaStorageAdapter,
  S3MediaStorageAdapter
} from './s3-media-storage.adapter';

@Module({
  controllers: [MediaController],
  providers: [
    MediaValidationService,
    MediaService,
    {
      provide: MEDIA_STORAGE_ADAPTER_TOKEN,
      inject: [API_CONFIG_TOKEN],
      useFactory: (config: ApiConfig): MediaStorageAdapter => {
        if (config.S3_DRIVER === 'memory') {
          return new InMemoryMediaStorageAdapter();
        }
        return new S3MediaStorageAdapter(config);
      }
    }
  ],
  exports: [MediaService, MediaValidationService, MEDIA_STORAGE_ADAPTER_TOKEN]
})
export class MediaModule {}
