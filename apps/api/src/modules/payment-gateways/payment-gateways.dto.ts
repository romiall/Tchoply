import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { PaymentGatewayProvider } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class UpsertPaymentGatewayConfigDto {
  @ApiProperty({ example: 'stripe_main' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  code!: string;

  @ApiProperty({ enum: ['generic_webhook', 'stripe', 'paystack', 'flutterwave', 'cinetpay', 'stub'] })
  @IsIn(['generic_webhook', 'stripe', 'paystack', 'flutterwave', 'cinetpay', 'stub'])
  provider!: PaymentGatewayProvider;

  @ApiProperty({ example: 'Passerelle Carte / Mobile Principale' })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  displayName!: string;

  @ApiPropertyOptional({ example: 'https://api.gateway.example/v1' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  apiBaseUrl?: string | null;

  @ApiProperty({ example: 'PAYMENT_STRIPE_API_KEY' })
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  secretRef!: string;

  @ApiProperty({ example: 'PAYMENT_STRIPE_WEBHOOK_SECRET' })
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  webhookSecretRef!: string;

  @ApiPropertyOptional({ type: [String], example: ['EUR', 'USD'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supportedCurrencies?: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ enum: ['active', 'archived'], default: 'active' })
  @IsOptional()
  @IsIn(['active', 'archived'])
  status?: 'active' | 'archived';
}

export class CreatePaymentLinkDto {
  @ApiProperty()
  @IsUUID()
  orderId!: string;

  @ApiPropertyOptional({ description: 'Code passerelle (sinon passerelle par défaut)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  gatewayCode?: string;

  @ApiPropertyOptional({ description: 'Montant en unités mineures (sinon solde restant dû de la commande)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  amountMinor?: number;

  @ApiPropertyOptional({ default: 24, description: 'Durée de validité en heures (1 à 168)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  expiresInHours?: number;
}

export class PaymentWebhookPayloadDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  providerRef?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiProperty({ example: 'paid' })
  @IsString()
  status!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  amountMinor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currencyCode?: string;
}
