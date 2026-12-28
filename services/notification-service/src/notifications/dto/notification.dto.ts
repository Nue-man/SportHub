import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export enum NotificationChannelDto {
  EMAIL = 'EMAIL',
  IN_APP = 'IN_APP',
}

export enum DeliveryStatusFilter {
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export class SendNotificationDto {
  @ApiProperty({ example: 'kc-user-uuid-123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  recipientUserId: string;

  @ApiProperty({ example: 'abebe.premium@sporthub.local' })
  @IsEmail()
  recipientEmail: string;

  @ApiProperty({ example: 'MEMBERSHIP_APPROVED' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  eventType: string;

  @ApiProperty({ example: 'Your SportHub membership was approved' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subject: string;

  @ApiProperty({ example: 'Please complete your monthly fee payment via Chapa.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body: string;

  @ApiPropertyOptional({
    enum: NotificationChannelDto,
    isArray: true,
    default: [NotificationChannelDto.EMAIL, NotificationChannelDto.IN_APP],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(NotificationChannelDto, { each: true })
  channels?: NotificationChannelDto[];

  @ApiPropertyOptional({
    description: 'Optional {{placeholder}} variables applied to template or message text',
    example: { memberName: 'Abebe', expiryDate: '2027-01-24' },
  })
  @IsOptional()
  @IsObject()
  templateVars?: Record<string, string | number>;
}

export class NotificationQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unreadOnly?: boolean = false;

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

export class DeliveryLogQueryDto {
  @ApiPropertyOptional({ enum: DeliveryStatusFilter })
  @IsOptional()
  @IsEnum(DeliveryStatusFilter)
  status?: DeliveryStatusFilter;

  @ApiPropertyOptional({ example: 'RENEWAL_REMINDER_7D' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  eventType?: string;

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
