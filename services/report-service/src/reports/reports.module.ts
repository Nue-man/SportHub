import { Module } from '@nestjs/common';
import { UpstreamClient } from '../clients/upstream.client';
import { ServiceTokenService } from '../common/service-token.service';
import { PrismaService } from '../prisma/prisma.service';
import { ExportService } from './export.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [ReportsController],
  providers: [
    PrismaService,
    ServiceTokenService,
    UpstreamClient,
    ExportService,
    ReportsService,
  ],
})
export class ReportsModule {}
