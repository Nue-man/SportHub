import { Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppRole, AuthenticatedRequest, Public, Roles } from './auth/roles';

@ApiTags('health')
@Controller()
export class HealthController {
  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Service liveness/readiness check' })
  health() {
    return {
      status: 'ok',
      service: process.env.SERVICE_NAME ?? 'report-service',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Get('reports/memberships')
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Filtered membership report (ADMIN only)' })
  membershipsPlaceholder() {
    return { status: 'NOT_IMPLEMENTED', items: [] };
  }
}
