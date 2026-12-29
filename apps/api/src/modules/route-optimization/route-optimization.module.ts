import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { RouteOptimizationController } from './route-optimization.controller';
import { RouteOptimizationService } from './route-optimization.service';

@Module({
  imports: [SettingsModule],
  controllers: [RouteOptimizationController],
  providers: [RouteOptimizationService],
  exports: [RouteOptimizationService]
})
export class RouteOptimizationModule {}
