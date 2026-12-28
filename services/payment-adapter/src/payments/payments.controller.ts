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
import { AppRole, AuthenticatedRequest, Public, Roles } from '../auth/roles';
import {
  ActivationQueryDto,
  InitializePaymentDto,
  PaymentHistoryQueryDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  private correlationId(req: AuthenticatedRequest): string | undefined {
    const val = req.headers['x-correlation-id'];
    return Array.isArray(val) ? val[0] : val;
  }

  @ApiBearerAuth()
  @Post('payments/initialize')
  @Roles(AppRole.MEMBER, AppRole.RECEPTIONIST, AppRole.ADMIN)
  @ApiOperation({ summary: 'Initialize Chapa Sandbox checkout' })
  initialize(
    @Body() dto: InitializePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.paymentsService.initializePayment(
      dto,
      idempotencyKey,
      this.correlationId(req),
    );
  }

  // Static routes registered before /payments/:id
  @ApiBearerAuth()
  @Get('payments/history')
  @Roles(AppRole.ADMIN, AppRole.MEMBER)
  @ApiOperation({ summary: 'View payment history' })
  history(@Query() query: PaymentHistoryQueryDto) {
    return this.paymentsService.listHistory(query);
  }

  @ApiBearerAuth()
  @Get('payments/tx/:txRef')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Lookup payment status by txRef' })
  byTxRef(@Param('txRef') txRef: string) {
    return this.paymentsService.getPaymentByTxRef(txRef);
  }

  @Public()
  @Post('payments/webhooks/chapa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signed Chapa Sandbox webhook callback' })
  webhook(
    @Body() payload: { tx_ref?: string; trx_ref?: string },
    @Headers('chapa-signature') chapaSig: string | undefined,
    @Headers('x-chapa-signature') xChapaSig: string | undefined,
    @Req() req: AuthenticatedRequest & { rawBody?: Buffer },
  ) {
    const rawBody = req.rawBody
      ? req.rawBody.toString('utf8')
      : JSON.stringify(payload);
    return this.paymentsService.handleChapaWebhook(
      rawBody,
      chapaSig ?? xChapaSig,
      payload,
      this.correlationId(req),
    );
  }

  @ApiBearerAuth()
  @Get('payments/:id')
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Get payment status and activation status (separate states)' })
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.paymentsService.getPayment(id);
  }

  @ApiBearerAuth()
  @Post('payments/:id/verify')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN, AppRole.RECEPTIONIST, AppRole.MEMBER)
  @ApiOperation({ summary: 'Trigger backend verification against Chapa Sandbox' })
  verify(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.paymentsService.verifyPayment(id, this.correlationId(req));
  }

  // ---- Admin activation retry (single button, no manual reconciliation) ----
  @ApiBearerAuth()
  @Get('admin/activations')
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'List activation delivery records (ADMIN only)' })
  listActivations(@Query() query: ActivationQueryDto) {
    return this.paymentsService.listActivations(query);
  }

  @ApiBearerAuth()
  @Post('admin/activations/:id/retry')
  @HttpCode(HttpStatus.OK)
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'Reset attempts and immediately retry activation (ADMIN only)' })
  retryActivation(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.paymentsService.retryActivation(id, this.correlationId(req));
  }

  // ---- Internal read endpoint for C6 report-service ----
  @ApiBearerAuth()
  @Get('internal/payments')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'List payments for reporting (INTERNAL_SERVICE only)' })
  listInternal(@Query() query: PaymentHistoryQueryDto) {
    return this.paymentsService.listHistory(query);
  }
}
