import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DependencyHealthDto {
  @ApiProperty({ enum: ['up', 'down'] })
  status!: 'up' | 'down';

  @ApiPropertyOptional({ example: 4 })
  latencyMs?: number;

  @ApiPropertyOptional({ example: 'ECONNREFUSED' })
  error?: string;
}

export class LivenessResponseDto {
  @ApiProperty({ example: 'ok' })
  status!: 'ok';

  @ApiProperty({ example: 'tchoply-api' })
  service!: string;

  @ApiProperty({ example: '0.1.0' })
  version!: string;

  @ApiProperty({ example: '2026-12-26T18:00:00.000Z' })
  timestamp!: string;
}

export class ReadinessChecksDto {
  @ApiProperty({ type: DependencyHealthDto })
  postgres!: DependencyHealthDto;

  @ApiProperty({ type: DependencyHealthDto })
  redis!: DependencyHealthDto;

  @ApiProperty({ type: DependencyHealthDto })
  storage!: DependencyHealthDto;
}

export class ReadinessResponseDto {
  @ApiProperty({ enum: ['ready', 'degraded'] })
  status!: 'ready' | 'degraded';

  @ApiProperty({ example: '2026-12-26T18:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ type: ReadinessChecksDto })
  checks!: ReadinessChecksDto;
}
