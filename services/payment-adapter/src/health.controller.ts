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
      service: process.env.SERVICE_NAME ?? 'payment-adapter',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Get('admin/activations')
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'List activation delivery records (ADMIN only)' })
  listActivationsPlaceholder() {
    return { status: 'NOT_IMPLEMENTED', items: [] };
  }
}
