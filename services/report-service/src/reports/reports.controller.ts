import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AppRole, AuthenticatedRequest, Roles } from '../auth/roles';
import { ExportQueryDto, ReportFilterDto } from './dto/report.dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@Roles(AppRole.ADMIN) // ALL report & export endpoints are strictly ADMIN-only!
@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  private correlationId(req: AuthenticatedRequest): string | undefined {
    const val = req.headers['x-correlation-id'];
    return Array.isArray(val) ? val[0] : val;
  }

  @Get('reports/memberships')
  @ApiOperation({ summary: 'Filtered membership report (ADMIN only)' })
  memberships(@Query() filter: ReportFilterDto, @Req() req: AuthenticatedRequest) {
    return this.reportsService.getMembershipsReport(filter, this.correlationId(req));
  }

  @Get('reports/plans')
  @ApiOperation({ summary: 'Monthly plans & activity breakdown report (ADMIN only)' })
  plans(@Query() filter: ReportFilterDto, @Req() req: AuthenticatedRequest) {
    return this.reportsService.getPlansReport(filter, this.correlationId(req));
  }

  @Get('reports/payments')
  @ApiOperation({ summary: 'Financial payment & revenue report (ADMIN only)' })
  payments(@Query() filter: ReportFilterDto, @Req() req: AuthenticatedRequest) {
    return this.reportsService.getPaymentsReport(filter, this.correlationId(req));
  }

  @Get('reports/renewals')
  @ApiOperation({ summary: 'Renewal report (ADMIN only)' })
  renewals(@Query() filter: ReportFilterDto, @Req() req: AuthenticatedRequest) {
    return this.reportsService.getRenewalsReport(filter, this.correlationId(req));
  }

  @Get('reports/registrations')
  @ApiOperation({ summary: 'Registration report (ADMIN only)' })
  registrations(@Query() filter: ReportFilterDto, @Req() req: AuthenticatedRequest) {
    return this.reportsService.getRegistrationsReport(filter, this.correlationId(req));
  }

  @Get('reports/export')
  @ApiOperation({ summary: 'Export filtered report to PDF or Excel (.xlsx) (ADMIN only)' })
  async export(
    @Query() query: ExportQueryDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const file = await this.reportsService.exportReport(
      query,
      req.user,
      this.correlationId(req),
    );
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Post('admin/reports/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh cached report snapshots from C1–C4 (ADMIN only)' })
  refresh(@Req() req: AuthenticatedRequest) {
    return this.reportsService.refreshSnapshots(this.correlationId(req));
  }
}
