import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';

export enum ReportType {
  MEMBERSHIPS = 'memberships',
  PLANS = 'plans',
  PAYMENTS = 'payments',
  RENEWALS = 'renewals',
  REGISTRATIONS = 'registrations',
}

export enum ExportFormatDto {
  PDF = 'pdf',
  XLSX = 'xlsx',
}

export class ReportFilterDto {
  @ApiPropertyOptional({ example: 'ACTIVE' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ example: 'STANDARD' })
  @IsOptional()
  @IsString()
  planCode?: string;

  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class ExportQueryDto extends ReportFilterDto {
  @ApiProperty({ enum: ReportType })
  @IsEnum(ReportType)
  type: ReportType;

  @ApiProperty({ enum: ExportFormatDto })
  @IsEnum(ExportFormatDto)
  format: ExportFormatDto;
}
