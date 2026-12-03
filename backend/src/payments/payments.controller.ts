import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  RawBodyRequest,
  Req,
  UseGuards
} from "@nestjs/common";
import { UserRole } from "@prisma/client";
import type { Request } from "express";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { CreatePaymentDto, VerifyPaymentDto } from "./dto/create-payment.dto";
import { PaymentsService } from "./payments.service";

@Controller("payments")
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get("providers")
  getProviders() {
    return this.paymentsService.getProviders();
  }

  @Post("checkout")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  createCheckout(@CurrentUser() user: AuthUser, @Body() input: CreatePaymentDto) {
    return this.paymentsService.createCheckout(user, input);
  }

  @Post("verify")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  verify(
    @CurrentUser() user: AuthUser,
    @Body() input: VerifyPaymentDto
  ) {
    return this.paymentsService.verifyForCustomer(user, input.reference, input.transactionId);
  }

  @Post("webhooks/paystack")
  paystackWebhook(
    @Headers("x-paystack-signature") signature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
    @Body() body: unknown
  ) {
    return this.paymentsService.handlePaystackWebhook(signature, request.rawBody, body);
  }

  @Post("webhooks/flutterwave")
  flutterwaveWebhook(
    @Headers("verif-hash") signature: string | undefined,
    @Body() body: unknown
  ) {
    return this.paymentsService.handleFlutterwaveWebhook(signature, body);
  }
}
