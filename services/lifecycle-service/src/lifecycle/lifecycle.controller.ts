import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppRole, AuthenticatedRequest, Roles } from '../auth/roles';
import {
  ApplyPaymentDto,
  CreateApplicationDto,
  CreateExitRequestDto,
  ExitDecisionDtoBody,
  ListQueryDto,
  ReasonDto,
  RejectApplicationDto,
} from './dto/lifecycle.dto';
import { LifecycleService } from './lifecycle.service';

@ApiTags('lifecycle')
@ApiBearerAuth()
@Controller()
export class LifecycleController {
  constructor(private readonly lifecycleService: LifecycleService) {}

  private correlationId(req: AuthenticatedRequest): string | undefined {
    const val = req.headers['x-correlation-id'];
    return Array.isArray(val) ? val[0] : val;
  }

  // ---- Applications ----
  @Post('applications')
  @Roles(AppRole.MEMBER, AppRole.RECEPTIONIST, AppRole.ADMIN)
  @ApiOperation({ summary: 'Submit monthly membership application' })
  submitApplication(
    @Body() dto: CreateApplicationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.submitApplication(dto, this.correlationId(req));
  }

  @Get('applications')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'List membership applications (MEMBER scoped to own memberId)' })
  listApplications(@Query() query: ListQueryDto, @Req() req: AuthenticatedRequest) {
    return this.lifecycleService.listApplications(query, req.user, this.correlationId(req));
  }

  @Post('applications/:id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Approve application -> AWAITING_PAYMENT (ADMIN only)' })
  approveApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.approveApplication(id, req.user, this.correlationId(req));
  }

  @Post('applications/:id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Reject application -> REJECTED (ADMIN only)' })
  rejectApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectApplicationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.rejectApplication(id, dto.reason, this.correlationId(req));
  }

  // ---- Memberships ----
  @Get('memberships')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'List memberships (ADMIN/RECEPTIONIST all; MEMBER own memberId)' })
  listMemberships(@Query() query: ListQueryDto, @Req() req: AuthenticatedRequest) {
    return this.lifecycleService.listMemberships(query, req.user, this.correlationId(req));
  }

  @Get('memberships/:id')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Get authoritative membership status & expiry date' })
  getMembership(@Param('id', ParseUUIDPipe) id: string) {
    return this.lifecycleService.getMembership(id);
  }

  @Get('memberships/:id/periods')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'List monthly membership periods (INITIAL, RENEWAL)' })
  getPeriods(@Param('id', ParseUUIDPipe) id: string) {
    return this.lifecycleService.getMembershipPeriods(id);
  }

  @Post('memberships/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Suspend membership (ADMIN only, mandatory reason)' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.suspendMembership(
      id,
      dto.reason,
      req.user,
      this.correlationId(req),
    );
  }

  @Post('memberships/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Approve reactivation without moving dates (ADMIN only)' })
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.reactivateMembership(id, this.correlationId(req));
  }

  @Post('memberships/:id/terminate')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({
    summary: 'Terminate membership (ADMIN only; remaining paid time forfeited unless manually refunded)',
  })
  terminate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.terminateMembership(
      id,
      dto.reason,
      req.user,
      this.correlationId(req),
    );
  }

  // ---- Exit Requests ----
  @Post('exit-requests')
  @Roles(AppRole.MEMBER)
  @ApiOperation({ summary: 'Submit exit request -> EXIT_PENDING (MEMBER only)' })
  submitExit(
    @Body() dto: CreateExitRequestDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.submitExitRequest(dto, this.correlationId(req));
  }

  @Get('exit-requests')
  @Roles(AppRole.ADMIN, AppRole.MEMBER)
  @ApiOperation({ summary: 'List exit requests (ADMIN all; MEMBER own membershipId)' })
  listExits(@Query() query: ListQueryDto, @Req() req: AuthenticatedRequest) {
    return this.lifecycleService.listExitRequests(query, req.user, this.correlationId(req));
  }

  @Post('exit-requests/:id/decision')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Approve or reject exit request (ADMIN only)' })
  decideExit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExitDecisionDtoBody,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.decideExitRequest(
      id,
      dto.decision,
      req.user,
      this.correlationId(req),
    );
  }

  // ---- Admin reminder trigger ----
  @Post('admin/reminders/run')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Manually trigger T-7 / T-3 / T-0 reminder scan (ADMIN only)' })
  runReminders() {
    return this.lifecycleService.runRenewalReminders();
  }

  // ---- Internal S2S endpoints (INTERNAL_SERVICE role enforced!) ----
  @Get('internal/memberships')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'List memberships for reporting (INTERNAL_SERVICE only)' })
  listInternal(@Query() query: ListQueryDto) {
    return this.lifecycleService.listMembershipsInternal(query);
  }

  @Get('internal/memberships/:id/summary')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Summary for billing renewal-window check (INTERNAL_SERVICE only)' })
  getSummaryInternal(@Param('id', ParseUUIDPipe) id: string) {
    return this.lifecycleService.getMembershipSummaryInternal(id);
  }

  @Get('internal/memberships/:memberId/entitlement')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Live QR status & activity check (INTERNAL_SERVICE only)' })
  getEntitlementInternal(
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Query('activity') activity: string,
  ) {
    return this.lifecycleService.getEntitlementInternal(memberId, activity ?? '');
  }

  @Post('internal/memberships/:id/apply-payment')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Idempotently apply verified monthly payment (INTERNAL_SERVICE only)' })
  applyPaymentInternal(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: ApplyPaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lifecycleService.applyPaymentInternal(
      id,
      idempotencyKey,
      dto,
      this.correlationId(req),
    );
  }
}
