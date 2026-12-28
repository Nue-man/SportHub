import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppRole, AuthenticatedRequest, Public, Roles } from '../auth/roles';
import { BillingService } from './billing.service';
import {
  CreateInvoiceDto,
  InvoiceQueryDto,
  MarkInvoicePaidDto,
  UpdatePlanDto,
  ValidatePlanSelectionDto,
} from './dto/billing.dto';

@ApiTags('billing')
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  private correlationId(req: AuthenticatedRequest): string | undefined {
    const val = req.headers['x-correlation-id'];
    return Array.isArray(val) ? val[0] : val;
  }

  @Public()
  @Get('activities')
  @ApiOperation({ summary: 'List the 5 supported sport activities' })
  listActivities() {
    return this.billingService.listActivities();
  }

  @Public()
  @Get('plans')
  @ApiOperation({ summary: 'List monthly plans (Basic=1, Standard=3, Premium=5)' })
  listPlans() {
    return this.billingService.listPlans();
  }

  @ApiBearerAuth()
  @Patch('plans/:id')
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Update monthly plan price/details (ADMIN only)' })
  updatePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.billingService.updatePlan(id, dto);
  }

  @ApiBearerAuth()
  @Post('invoices')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({
    summary: 'Create monthly invoice (INITIAL or RENEWAL within 7-day window)',
  })
  createInvoice(@Body() dto: CreateInvoiceDto, @Req() req: AuthenticatedRequest) {
    return this.billingService.createInvoice(dto, this.correlationId(req));
  }

  @ApiBearerAuth()
  @Get('invoices')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'List invoices' })
  listInvoices(@Query() query: InvoiceQueryDto) {
    return this.billingService.listInvoices(query);
  }

  @ApiBearerAuth()
  @Get('invoices/:id')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Get invoice by ID' })
  getInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingService.getInvoice(id);
  }

  // ---- Internal S2S endpoints (INTERNAL_SERVICE role explicitly enforced) ----

  @ApiBearerAuth()
  @Post('internal/plans/validate')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Validate plan & activity limit (INTERNAL_SERVICE only)' })
  validatePlan(@Body() dto: ValidatePlanSelectionDto) {
    return this.billingService.validatePlanSelection(dto);
  }

  @ApiBearerAuth()
  @Get('internal/invoices')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'List invoices for reporting (INTERNAL_SERVICE only)' })
  listInvoicesInternal(@Query() query: InvoiceQueryDto) {
    return this.billingService.listInvoices(query);
  }

  @ApiBearerAuth()
  @Get('internal/invoices/:id/payable')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({
    summary: 'Minimal payable amount for payment-adapter (INTERNAL_SERVICE only)',
  })
  getPayableInternal(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingService.getPayableInternal(id);
  }

  @ApiBearerAuth()
  @Get('internal/invoices/:id/purchase-details')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({
    summary: 'Authoritative purchase details incl. selectedActivities (INTERNAL_SERVICE only)',
  })
  getPurchaseDetailsInternal(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingService.getPurchaseDetailsInternal(id);
  }

  @ApiBearerAuth()
  @Post('internal/invoices/:id/mark-paid')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({
    summary: 'Idempotently mark invoice PAID with linked periodId (INTERNAL_SERVICE only)',
  })
  markPaidInternal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkInvoicePaidDto,
  ) {
    return this.billingService.markPaidInternal(id, dto);
  }
}
