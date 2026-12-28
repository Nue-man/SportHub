import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './auth/roles';

@ApiTags('health')
@Controller()
export class HealthController {
  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Service liveness/readiness check' })
  health() {
    return {
      status: 'ok',
      service: process.env.SERVICE_NAME ?? 'lifecycle-service',
      timestamp: new Date().toISOString(),
    };
  }
}
