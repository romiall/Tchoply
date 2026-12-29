import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  RawBodyRequest,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import type { RequestWithCorrelation } from '../../common/observability/correlation-id.middleware';
import { CurrentActor, Public, RequirePermissions, SkipCsrf } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { MetaOmnichannelPayload, OmnichannelService } from './omnichannel.service';

export class UpsertOmnichannelIntegrationDto {
  @ApiProperty({ enum: ['facebook_messenger', 'instagram_dm'] })
  @IsIn(['facebook_messenger', 'instagram_dm'])
  channel!: 'facebook_messenger' | 'instagram_dm';

  @ApiProperty()
  @IsString()
  @Length(2, 128)
  accountExternalId!: string;

  @ApiProperty()
  @IsString()
  @Length(2, 128)
  pageOrIgId!: string;

  @ApiProperty()
  @IsString()
  @Length(2, 40)
  displayHandle!: string;

  @ApiProperty()
  @IsString()
  @Length(2, 128)
  secretRef!: string;
}

@ApiTags('webhooks')
@Public()
@SkipCsrf()
@Controller('webhooks/meta/omnichannel')
export class OmnichannelWebhookController {
  constructor(private readonly omnichannel: OmnichannelService) {}

  @Get()
  @ApiOperation({ summary: 'Challenge de vérification Meta Messenger / Instagram DM (Phase 2)' })
  verify(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') verifyToken?: string,
    @Query('hub.challenge') challenge?: string
  ) {
    return this.omnichannel.verifyChallenge(mode, verifyToken, challenge);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ingestion HMAC idempotente Messenger & Instagram DM vers Discussions SSE' })
  receive(
    @Req() req: RawBodyRequest<RequestWithCorrelation>,
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
    @Body() payload: MetaOmnichannelPayload
  ) {
    return this.omnichannel.ingestMetaOmnichannelWebhook({
      rawBody: req.rawBody,
      signatureHeader,
      payload,
      correlationId: req.correlationId ?? 'unknown'
    });
  }
}

@ApiTags('omnichannel')
@Controller('omnichannel')
export class OmnichannelAdminController {
  constructor(private readonly omnichannel: OmnichannelService) {}

  @Put('integrations')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Configurer un canal Messenger ou Instagram DM (Phase 2 — M08_OMNICHANNEL)' })
  upsert(
    @Body() dto: UpsertOmnichannelIntegrationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.omnichannel.upsertSocialIntegration(dto, actor, req.correlationId ?? 'unknown');
  }
}
