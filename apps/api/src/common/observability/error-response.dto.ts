import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorResponseDto {
  @ApiProperty({
    description: 'Code métier ou technique stable exploitable par les clients.',
    example: 'VALIDATION_ERROR'
  })
  code!: string;

  @ApiProperty({
    description: 'Message compréhensible sans exposition de secret ni trace interne.',
    example: 'Les paramètres transmis sont invalides.'
  })
  message!: string;

  @ApiProperty({
    description: 'Identifiant de corrélation de la requête pour le diagnostic.',
    example: 'c57f7bc0-0e61-4d4a-94dc-52f8c74a4f38'
  })
  correlationId!: string;

  @ApiProperty({
    description: 'Horodatage UTC ISO-8601.',
    example: '2026-12-26T18:00:00.000Z'
  })
  timestamp!: string;

  @ApiPropertyOptional({
    description: 'Détails structurés non sensibles (ex. champs invalides).',
    type: 'object',
    additionalProperties: true
  })
  details?: Record<string, unknown>;
}
