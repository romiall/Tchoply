import { Module } from '@nestjs/common';
import type { ApiConfig } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { CrmModule } from '../crm/crm.module';
import { OrdersModule } from '../orders/orders.module';
import { SettingsModule } from '../settings/settings.module';
import { StocksModule } from '../stocks/stocks.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { AiAdminController } from './ai-admin.controller';
import { AiGatewayService } from './ai-gateway.service';
import {
  RoutingMediaAnalysisAdapter,
  RoutingSpeechToTextAdapter,
  RoutingTextProviderAdapter
} from './ai-live-providers';
import {
  AI_MEDIA_ADAPTER_TOKEN,
  AI_STT_ADAPTER_TOKEN,
  AI_TEXT_ADAPTER_TOKEN
} from './ai-provider.interfaces';
import { AiToolsService } from './ai-tools.service';

@Module({
  imports: [
    CatalogModule,
    StocksModule,
    CrmModule,
    OrdersModule,
    SettingsModule,
    WhatsAppModule,
    ConversationsModule
  ],
  controllers: [AiAdminController],
  providers: [
    {
      provide: AI_TEXT_ADAPTER_TOKEN,
      inject: [API_CONFIG_TOKEN],
      useFactory: (config: ApiConfig) => new RoutingTextProviderAdapter(config)
    },
    {
      provide: AI_STT_ADAPTER_TOKEN,
      inject: [API_CONFIG_TOKEN],
      useFactory: (config: ApiConfig) => new RoutingSpeechToTextAdapter(config)
    },
    {
      provide: AI_MEDIA_ADAPTER_TOKEN,
      inject: [API_CONFIG_TOKEN],
      useFactory: (config: ApiConfig) => new RoutingMediaAnalysisAdapter(config)
    },
    AiToolsService,
    AiGatewayService
  ],
  exports: [AiGatewayService, AiToolsService]
})
export class AiModule {}
