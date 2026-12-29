import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator';

export class OptimizeRouteStopDto {
  @ApiProperty()
  @IsUUID()
  missionId!: string;

  @ApiProperty({ example: 4.0511 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 9.7679 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiProperty({ example: 'Secteur Nord — Client #12' })
  @IsString()
  @MaxLength(200)
  label!: string;
}

export class OptimizeRoutesDto {
  @ApiProperty({ example: '2026-12-30T08:00:00Z' })
  @IsDateString()
  plannedDate!: string;

  @ApiProperty({ example: 4.0483 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  depotLat!: number;

  @ApiProperty({ example: 9.7043 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  depotLng!: number;

  @ApiProperty({ type: [OptimizeRouteStopDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OptimizeRouteStopDto)
  stops!: OptimizeRouteStopDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  courierUserIds?: string[];

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxStopsPerRoute?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @IsNumber()
  @Min(5)
  @Max(120)
  averageSpeedKmh?: number;

  @ApiPropertyOptional({ default: 8 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  serviceMinutesPerStop?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  returnToDepot?: boolean;
}
