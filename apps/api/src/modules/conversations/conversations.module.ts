import { Module } from '@nestjs/common';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { EventsController } from './events.controller';

@Module({
  imports: [WhatsAppModule],
  controllers: [ConversationsController, EventsController],
  providers: [ConversationsService],
  exports: [ConversationsService]
})
export class ConversationsModule {}
