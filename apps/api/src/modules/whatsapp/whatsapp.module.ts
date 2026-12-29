import { Module } from '@nestjs/common';
import type { ApiConfig } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { CrmModule } from '../crm/crm.module';
import {
  OmnichannelAdminController,
  OmnichannelWebhookController
} from './omnichannel.controller';
import { OmnichannelService } from './omnichannel.service';
import { WhatsAppAdminController } from './whatsapp-admin.controller';
import {
  InMemoryWhatsAppAdapter,
  MetaCloudWhatsAppAdapter,
  WHATSAPP_ADAPTER_TOKEN,
  WhatsAppChannelAdapter
} from './whatsapp-adapter.interface';
import { WhatsAppService } from './whatsapp.service';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller';

@Module({
  imports: [CrmModule],
  controllers: [
    WhatsAppWebhookController,
    WhatsAppAdminController,
    OmnichannelWebhookController,
    OmnichannelAdminController
  ],
  providers: [
    WhatsAppService,
    OmnichannelService,
    {
      provide: WHATSAPP_ADAPTER_TOKEN,
      inject: [API_CONFIG_TOKEN],
      useFactory: (config: ApiConfig): WhatsAppChannelAdapter => {
        if (config.NODE_ENV === 'test' && !config.META_ACCESS_TOKEN) {
          return new InMemoryWhatsAppAdapter();
        }
        return new MetaCloudWhatsAppAdapter(config.META_ACCESS_TOKEN, {
          graphBaseUrl: config.META_GRAPH_API_BASE_URL
        });
      }
    }
  ],
  exports: [WhatsAppService, OmnichannelService, WHATSAPP_ADAPTER_TOKEN]
})
export class WhatsAppModule {}
