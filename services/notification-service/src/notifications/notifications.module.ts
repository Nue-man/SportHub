import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { SmtpMailerService } from './smtp-mailer.service';

@Module({
  controllers: [NotificationsController],
  providers: [PrismaService, SmtpMailerService, NotificationsService],
})
export class NotificationsModule {}
