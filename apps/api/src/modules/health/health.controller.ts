import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/auth.decorators';
import { LivenessResponseDto, ReadinessResponseDto } from './health.dto';
import { HealthService } from './health.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Sonde de vivacité du processus API' })
  @ApiResponse({ status: 200, type: LivenessResponseDto })
  getLiveness(): LivenessResponseDto {
    return {
      status: 'ok',
      service: 'tchoply-api',
      version: '0.1.0',
      timestamp: new Date().toISOString()
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Sonde de disponibilité des dépendances (PostgreSQL, Redis, S3)' })
  @ApiResponse({ status: 200, type: ReadinessResponseDto })
  @ApiResponse({ status: 503, type: ReadinessResponseDto })
  async getReadiness(@Res() res: Response): Promise<void> {
    const report = await this.healthService.checkReadiness();
    const statusCode =
      report.status === 'ready' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
    res.status(statusCode).json(report);
  }
}
