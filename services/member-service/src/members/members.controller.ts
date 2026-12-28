import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AppRole, AuthenticatedRequest, Roles } from '../auth/roles';
import {
  CreateMemberDto,
  MemberQueryDto,
  RevokeQrDto,
  UpdateMemberProfileDto,
  VerifyQrDto,
} from './dto/member.dto';
import { MembersService } from './members.service';

@ApiTags('members')
@ApiBearerAuth()
@Controller()
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  private correlationId(req: AuthenticatedRequest): string | undefined {
    const val = req.headers['x-correlation-id'];
    return Array.isArray(val) ? val[0] : val;
  }

  @Post('members')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Register a member (self or receptionist-assisted)' })
  register(@Body() dto: CreateMemberDto, @Req() req: AuthenticatedRequest) {
    return this.membersService.registerMember(dto, req.user, this.correlationId(req));
  }

  @Get('members')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST)
  @ApiOperation({ summary: 'Search/list members (ADMIN, RECEPTIONIST)' })
  list(@Query() query: MemberQueryDto) {
    return this.membersService.listMembers(query);
  }

  // Static routes MUST be registered before /members/:id
  @Get('members/me')
  @Roles(AppRole.MEMBER, AppRole.ADMIN, AppRole.RECEPTIONIST)
  @ApiOperation({ summary: 'Get authenticated member profile' })
  getMe(@Req() req: AuthenticatedRequest) {
    return this.membersService.getMe(req.user);
  }

  @Patch('members/me')
  @Roles(AppRole.MEMBER, AppRole.ADMIN, AppRole.RECEPTIONIST)
  @ApiOperation({ summary: 'Update authenticated member profile' })
  updateMe(@Body() dto: UpdateMemberProfileDto, @Req() req: AuthenticatedRequest) {
    return this.membersService.updateMe(dto, req.user);
  }

  @Get('members/me/qr')
  @Roles(AppRole.MEMBER, AppRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiOperation({
    summary: 'Retrieve current member active QR token on any logged-in device',
  })
  getMyQr(@Req() req: AuthenticatedRequest) {
    return this.membersService.getMyActiveQr(req.user);
  }

  @Post('members/qr/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST)
  @ApiOperation({
    summary:
      'Verify scanned QR token against live Lifecycle status & activity (7 outcomes incl. NOT_ACTIVE)',
  })
  verifyQr(@Body() dto: VerifyQrDto, @Req() req: AuthenticatedRequest) {
    return this.membersService.verifyQr(
      dto.token,
      dto.activityCode,
      this.correlationId(req),
    );
  }

  @Get('members/:id')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Get member by ID (ADMIN, RECEPTIONIST, or owner MEMBER)' })
  getById(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.membersService.getById(id, req.user);
  }

  @Post('members/:id/qr/generate')
  @Roles(AppRole.ADMIN, AppRole.MEMBER)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiOperation({ summary: 'Generate initial QR token for a member' })
  generateQr(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.membersService.generateQr(id, req.user);
  }

  @Post('members/:id/qr/regenerate')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN, AppRole.MEMBER)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiOperation({
    summary: 'Regenerate QR token (invalidates prior token and issues new one)',
  })
  regenerateQr(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.membersService.regenerateQr(id, req.user);
  }

  @Post('members/:id/qr/revoke')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Revoke a member QR token (ADMIN only, mandatory reason)' })
  revokeQr(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeQrDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.membersService.revokeQr(
      id,
      dto.reason,
      req.user,
      this.correlationId(req),
    );
  }

  @Get('internal/members')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'List members for reporting (INTERNAL_SERVICE only)' })
  listInternal(@Query() query: MemberQueryDto) {
    return this.membersService.listMembers(query);
  }

  @Get('internal/members/:id')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Internal member existence lookup (INTERNAL_SERVICE only)' })
  getInternal(@Param('id', ParseUUIDPipe) id: string) {
    return this.membersService.getMemberInternal(id);
  }
}
