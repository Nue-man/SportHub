import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum SportActivityCode {
  FOOTBALL = 'FOOTBALL',
  BASKETBALL = 'BASKETBALL',
  SWIMMING = 'SWIMMING',
  GYM = 'GYM',
  TENNIS = 'TENNIS',
}

export enum QrVerificationOutcome {
  VALID = 'VALID',
  NOT_ACTIVE = 'NOT_ACTIVE',
  INVALID = 'INVALID',
  EXPIRED = 'EXPIRED',
  SUSPENDED = 'SUSPENDED',
  TERMINATED = 'TERMINATED',
  ACTIVITY_NOT_ALLOWED = 'ACTIVITY_NOT_ALLOWED',
}

export class CreateMemberDto {
  @ApiProperty({ example: 'Abebe Tesfaye' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ example: 'abebe.member@sporthub.local' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: '+251911000001' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'Tigist Tesfaye (+251911000002)' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  emergencyContact?: string;

  @ApiPropertyOptional({ example: 'Bole, Addis Ababa' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @ApiPropertyOptional({
    description:
      'Optional Keycloak user ID for staff-assisted registration. MEMBER self-registration always uses token sub.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  keycloakUserId?: string;
}

export class UpdateMemberProfileDto {
  @ApiPropertyOptional({ example: 'Abebe Tesfaye' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: '+251911000001' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'Tigist Tesfaye (+251911000002)' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  emergencyContact?: string;

  @ApiPropertyOptional({ example: 'Bole, Addis Ababa' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;
}

export class RevokeQrDto {
  @ApiProperty({ example: 'Lost membership phone reported by member' })
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class VerifyQrDto {
  @ApiProperty({ description: 'Opaque raw QR token read from scanner' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  token: string;

  @ApiProperty({ enum: SportActivityCode, example: SportActivityCode.SWIMMING })
  @IsEnum(SportActivityCode)
  activityCode: SportActivityCode;
}

export class MemberQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email, or member number' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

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
