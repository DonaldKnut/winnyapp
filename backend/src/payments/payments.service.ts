import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException
} from "@nestjs/common";
import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { OrdersService } from "../orders/orders.service";
import type { AuthUser } from "../auth/auth.types";
import type { CreatePaymentDto } from "./dto/create-payment.dto";

type PaymentLineSnapshot = {
  productId: string;
  variantId?: string;
  variantName?: string;
  name: string;
  unitPrice: number;
  quantity: number;
  vendorId: string;
  storeId: string;
  currency: string;
};

type ProviderVerification = {
  successful: boolean;
  amountMinor: number;
  currency: string;
  reference: string;
};

const logger = new Logger("PaymentsService");

function minorUnitFactor(currency: string): number {
  try {
    const digits = new Intl.NumberFormat("en", {
      style: "currency",
      currency
    }).resolvedOptions().maximumFractionDigits ?? 2;
    return 10 ** digits;
  } catch {
    throw new BadRequestException("This store uses an unsupported payment currency.");
  }
}

function safeEqual(first: string | undefined, second: string | undefined): boolean {
  if (!first || !second) return false;
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return firstBuffer.length === secondBuffer.length && timingSafeEqual(firstBuffer, secondBuffer);
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService
  ) {}

  getProviders() {
    return {
      paystack: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
      flutterwave: Boolean(
        process.env.FLUTTERWAVE_SECRET_KEY?.trim() &&
        process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH?.trim()
      )
    };
  }

  async createCheckout(customer: AuthUser, input: CreatePaymentDto) {
    const secret = this.getSecret(input.provider);
    const customerRecord = await this.prisma.user.findUnique({
      where: { id: customer.id },
      select: { email: true }
    });
    if (!customerRecord) throw new NotFoundException("Customer account not found.");

    const requested = new Map<string, { productId: string; variantId?: string; quantity: number }>();
    for (const item of input.items) {
      const key = `${item.productId}\u0000${item.variantId ?? ""}`;
      const previous = requested.get(key);
      const quantity = (previous?.quantity ?? 0) + item.quantity;
      if (quantity > 50) throw new BadRequestException("A maximum of 50 of each item can be ordered.");
      requested.set(key, {
        productId: item.productId,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        quantity
      });
    }

    const productIds = [...new Set([...requested.values()].map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, store: { isOpen: true } },
      select: {
        id: true,
        name: true,
        price: true,
        storeId: true,
        store: { select: { id: true, vendorId: true, currency: true } },
        variants: { select: { id: true, name: true, price: true } }
      }
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    if (products.length !== productIds.length) {
      throw new BadRequestException("One or more menu items are unavailable. Refresh the menu and try again.");
    }

    const lines: PaymentLineSnapshot[] = [];
    for (const item of requested.values()) {
      const product = productsById.get(item.productId);
      if (!product) throw new BadRequestException("A menu item is no longer available.");
      const variant = item.variantId
        ? product.variants.find((candidate) => candidate.id === item.variantId)
        : undefined;
      if ((product.variants.length > 0 && !variant) || (item.variantId && !variant)) {
        throw new BadRequestException("A selected size or portion is no longer available.");
      }
      lines.push({
        productId: product.id,
        ...(variant ? { variantId: variant.id, variantName: variant.name } : {}),
        name: variant ? `${product.name} (${variant.name})` : product.name,
        unitPrice: variant?.price ?? product.price,
        quantity: item.quantity,
        vendorId: product.store.vendorId,
        storeId: product.storeId,
        currency: product.store.currency.toUpperCase()
      });
    }

    const currencies = new Set(lines.map((line) => line.currency));
    if (currencies.size !== 1) {
      throw new BadRequestException("Checkout supports one currency at a time. Remove items in other currencies and try again.");
    }
    const currency = lines[0].currency;
    const factor = minorUnitFactor(currency);
    const grouped = new Map<string, PaymentLineSnapshot[]>();
    for (const line of lines) {
      const storeLines = grouped.get(line.storeId) ?? [];
      storeLines.push(line);
      grouped.set(line.storeId, storeLines);
    }
    const total = [...grouped.values()].reduce(
      (sum, storeLines) => sum + storeLines.reduce((subtotal, line) => subtotal + line.unitPrice * line.quantity, 0) + Math.round(3.5 * factor) / factor,
      0
    );
    const amountMinor = Math.round(total * factor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) {
      throw new BadRequestException("The order total is invalid.");
    }

    const reference = `SAV-${customer.id.slice(0, 8)}-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const attempt = await this.prisma.paymentAttempt.create({
      data: {
        reference,
        provider: input.provider,
        amountMinor,
        currency,
        customerId: customer.id,
        customerName: input.customerName.trim(),
        deliveryAddress: input.deliveryAddress.trim(),
        itemsJson: JSON.stringify(lines)
      }
    });

    try {
      const redirectUrl = input.provider === PaymentProvider.PAYSTACK
        ? await this.initializePaystack({
            secret,
            email: customerRecord.email,
            reference,
            amountMinor,
            currency,
            name: input.customerName
          })
        : await this.initializeFlutterwave({
            secret,
            email: customerRecord.email,
            reference,
            amount: total,
            currency,
            name: input.customerName
          });
      return { reference: attempt.reference, redirectUrl };
    } catch (error) {
      await this.prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: PaymentStatus.FAILED }
      });
      throw error;
    }
  }

  async verifyForCustomer(customer: AuthUser, reference: string, transactionId?: string) {
    const attempt = await this.prisma.paymentAttempt.findUnique({ where: { reference } });
    if (!attempt || attempt.customerId !== customer.id) {
      throw new NotFoundException("Payment reference not found.");
    }
    return this.verifyAndComplete(attempt.reference, transactionId);
  }

  async handlePaystackWebhook(signature: string | undefined, rawBody: Buffer | undefined, body: unknown) {
    const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
    const expected = secret && rawBody
      ? createHmac("sha512", secret).update(rawBody).digest("hex")
      : undefined;
    if (!safeEqual(signature, expected)) throw new UnauthorizedException("Invalid Paystack webhook signature.");

    if (!body || typeof body !== "object") return { received: true };
    const event = body as { event?: unknown; data?: { reference?: unknown } };
    if (event.event === "charge.success" && typeof event.data?.reference === "string") {
      await this.verifyAndComplete(event.data.reference);
    }
    return { received: true };
  }

  async handleFlutterwaveWebhook(signature: string | undefined, body: unknown) {
    const secretHash = process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH?.trim();
    if (!safeEqual(signature, secretHash)) {
      throw new UnauthorizedException("Invalid Flutterwave webhook signature.");
    }
    if (!body || typeof body !== "object") return { received: true };
    const event = body as { event?: unknown; data?: { id?: unknown; tx_ref?: unknown } };
    if (
      event.event === "charge.completed" &&
      typeof event.data?.id === "number" &&
      typeof event.data.tx_ref === "string"
    ) {
      await this.verifyAndComplete(event.data.tx_ref, String(event.data.id));
    }
    return { received: true };
  }

  private getSecret(provider: PaymentProvider): string {
    const secret = provider === PaymentProvider.PAYSTACK
      ? process.env.PAYSTACK_SECRET_KEY?.trim()
      : process.env.FLUTTERWAVE_SECRET_KEY?.trim();
    if (!secret) {
      const providerName = provider === PaymentProvider.PAYSTACK ? "PAYSTACK_SECRET_KEY" : "FLUTTERWAVE_SECRET_KEY";
      throw new ServiceUnavailableException(`Payments are not configured. Add ${providerName} to backend/.env.`);
    }
    return secret;
  }

  private frontendUrl(): string {
    return (
      process.env.PUBLIC_FRONTEND_URL?.trim() ||
      process.env.FRONTEND_ORIGIN?.split(",")[0]?.trim() ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");
  }

  private async initializePaystack(input: {
    secret: string;
    email: string;
    reference: string;
    amountMinor: number;
    currency: string;
    name: string;
  }): Promise<string> {
    const response = await this.providerFetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: input.email,
        amount: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
        callback_url: `${this.frontendUrl()}/cart?payment=return&reference=${encodeURIComponent(input.reference)}`,
        metadata: { customer_name: input.name }
      })
    });
    const result = await response.json() as {
      status?: boolean;
      data?: { authorization_url?: string };
    };
    if (!response.ok || result.status !== true || !result.data?.authorization_url) {
      throw new ServiceUnavailableException("Paystack could not start this payment. Check the provider configuration and try again.");
    }
    return result.data.authorization_url;
  }

  private async initializeFlutterwave(input: {
    secret: string;
    email: string;
    reference: string;
    amount: number;
    currency: string;
    name: string;
  }): Promise<string> {
    const response = await this.providerFetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        tx_ref: input.reference,
        amount: input.amount,
        currency: input.currency,
        redirect_url: `${this.frontendUrl()}/cart?payment=return&reference=${encodeURIComponent(input.reference)}`,
        customer: { email: input.email, name: input.name },
        customizations: { title: "Savor order", description: "Payment for your Savor order" }
      })
    });
    const result = await response.json() as {
      status?: string;
      data?: { link?: string };
    };
    if (!response.ok || result.status !== "success" || !result.data?.link) {
      throw new ServiceUnavailableException("Flutterwave could not start this payment. Check the provider configuration and try again.");
    }
    return result.data.link;
  }

  private async providerFetch(url: string, options: RequestInit): Promise<Response> {
    try {
      return await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Payment provider request failed: ${error.name}`);
      }
      throw new ServiceUnavailableException("The payment provider is temporarily unavailable. Please try again.");
    }
  }

  private async verifyAndComplete(reference: string, transactionId?: string) {
    const attempt = await this.prisma.paymentAttempt.findUnique({ where: { reference } });
    if (!attempt) throw new NotFoundException("Payment reference not found.");
    if (attempt.status === PaymentStatus.PAID) {
      return { status: attempt.status, orderIds: this.parseOrderIds(attempt.orderIdsJson) };
    }

    const verification = attempt.provider === PaymentProvider.PAYSTACK
      ? await this.verifyPaystack(attempt.reference, attempt.currency)
      : await this.verifyFlutterwave(
          attempt.reference,
          transactionId,
          attempt.currency
        );
    if (!verification.successful) {
      return { status: attempt.status, orderIds: [] as string[] };
    }
    if (
      verification.reference !== attempt.reference ||
      verification.currency.toUpperCase() !== attempt.currency.toUpperCase() ||
      verification.amountMinor !== attempt.amountMinor
    ) {
      throw new BadRequestException("The verified payment does not match this order.");
    }

    const staleBefore = new Date(Date.now() - 2 * 60_000);
    await this.prisma.paymentAttempt.updateMany({
      where: {
        id: attempt.id,
        status: PaymentStatus.PROCESSING,
        updatedAt: { lt: staleBefore }
      },
      data: { status: PaymentStatus.PENDING }
    });
    const claim = await this.prisma.paymentAttempt.updateMany({
      where: { id: attempt.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.PROCESSING }
    });
    if (claim.count === 0) {
      const latest = await this.prisma.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
      return { status: latest.status, orderIds: this.parseOrderIds(latest.orderIdsJson) };
    }

    try {
      const lines = JSON.parse(attempt.itemsJson) as PaymentLineSnapshot[];
      const grouped = new Map<string, PaymentLineSnapshot[]>();
      for (const line of lines) {
        const storeLines = grouped.get(line.storeId) ?? [];
        storeLines.push(line);
        grouped.set(line.storeId, storeLines);
      }

      const created = await this.prisma.$transaction(async (transaction) => {
        const orders = [];
        for (const [storeId, storeLines] of grouped) {
          const subtotal = storeLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
          const factor = minorUnitFactor(storeLines[0].currency);
          const deliveryFee = Math.round(3.5 * factor) / factor;
          orders.push(await transaction.order.create({
            data: {
              customerId: attempt.customerId,
              storeId,
              customerName: attempt.customerName,
              deliveryAddress: attempt.deliveryAddress,
              subtotal,
              deliveryFee,
              total: subtotal + deliveryFee,
              items: {
                create: storeLines.map((line) => ({
                  productId: line.productId,
                  variantName: line.variantName,
                  name: line.name,
                  unitPrice: line.unitPrice,
                  quantity: line.quantity
                }))
              }
            },
            select: { id: true, store: { select: { vendorId: true } } }
          }));
        }
        await transaction.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: PaymentStatus.PAID,
            orderIdsJson: JSON.stringify(orders.map((order) => order.id))
          }
        });
        return orders;
      });

      this.ordersService.publishCreatedOrders(
        attempt.customerId,
        created.map((order) => ({ id: order.id, vendorId: order.store.vendorId }))
      );
      return { status: PaymentStatus.PAID, orderIds: created.map((order) => order.id) };
    } catch (error) {
      await this.prisma.paymentAttempt.updateMany({
        where: { id: attempt.id, status: PaymentStatus.PROCESSING },
        data: { status: PaymentStatus.PENDING }
      });
      throw error;
    }
  }

  private async verifyPaystack(reference: string, currency: string): Promise<ProviderVerification> {
    const secret = this.getSecret(PaymentProvider.PAYSTACK);
    const response = await this.providerFetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    const result = await response.json() as {
      status?: boolean;
      data?: { status?: string; reference?: string; amount?: number; currency?: string };
    };
    if (!response.ok || result.status !== true || !result.data) {
      throw new ServiceUnavailableException("Paystack could not verify this payment.");
    }
    return {
      successful: result.data.status === "success",
      reference: result.data.reference ?? "",
      amountMinor: result.data.amount ?? -1,
      currency: result.data.currency ?? currency
    };
  }

  private async verifyFlutterwave(
    reference: string,
    transactionId: string | undefined,
    currency: string
  ): Promise<ProviderVerification> {
    if (!transactionId || !/^\d{1,30}$/.test(transactionId)) {
      throw new BadRequestException("Flutterwave did not return a valid transaction ID.");
    }
    const secret = this.getSecret(PaymentProvider.FLUTTERWAVE);
    const response = await this.providerFetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    const result = await response.json() as {
      status?: string;
      data?: { status?: string; tx_ref?: string; amount?: number; currency?: string };
    };
    if (!response.ok || result.status !== "success" || !result.data) {
      throw new ServiceUnavailableException("Flutterwave could not verify this payment.");
    }
    const factor = minorUnitFactor(result.data.currency ?? currency);
    return {
      successful: result.data.status === "successful",
      reference: result.data.tx_ref ?? "",
      amountMinor: Math.round((result.data.amount ?? 0) * factor),
      currency: result.data.currency ?? currency
    };
  }

  private parseOrderIds(value: string): string[] {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) && parsed.every((id) => typeof id === "string") ? parsed : [];
    } catch {
      return [];
    }
  }
}
