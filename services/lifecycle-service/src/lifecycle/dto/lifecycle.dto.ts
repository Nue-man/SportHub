import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum ExitDecisionDto {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
}

export class CreateApplicationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  memberId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  planId: string;

  @ApiProperty({ example: ['FOOTBALL', 'SWIMMING'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsString({ each: true })
  selectedActivities: string[];
}

export class RejectApplicationDto {
  @ApiProperty({ example: 'Incomplete registration details' })
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class ReasonDto {
  @ApiProperty({ example: 'Policy violation reported at swimming pool' })
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class CreateExitRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  membershipId: string;

  @ApiProperty({ example: 'Relocating to another city' })
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class ExitDecisionDtoBody {
  @ApiProperty({ enum: ExitDecisionDto })
  @IsEnum(ExitDecisionDto)
  decision: ExitDecisionDto;
}

export class ApplyPaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  paymentId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  invoiceId: string;
}

export class ListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  memberId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  membershipId?: string;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}
