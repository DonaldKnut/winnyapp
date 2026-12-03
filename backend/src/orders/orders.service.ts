import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { OrderStatus, UserRole } from "@prisma/client";
import type { MessageEvent } from "@nestjs/common";
import { Observable, Subject, filter, map, merge } from "rxjs";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import type { CreateOrderDto } from "./dto/create-order.dto";
import type { CreateOrderMessageDto } from "./dto/create-order-message.dto";
import type { CreateReviewDto } from "./dto/create-review.dto";
import type { AssignDeliveryAgentDto } from "./dto/assign-delivery-agent.dto";
import type { UpdateOrderStatusDto } from "./dto/update-order-status.dto";
import type { UpdateDeliveryLocationDto } from "./dto/update-delivery-location.dto";

const orderInclude = {
  items: {
    select: { id: true, name: true, variantName: true, unitPrice: true, quantity: true }
  },
  store: {
    select: {
      id: true,
      name: true,
      currency: true,
      whatsappNumber: true,
      reviews: {
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          customer: { select: { name: true } }
        },
        orderBy: { createdAt: "desc" as const },
        take: 3
      }
    }
  },
  review: { select: { id: true, rating: true, comment: true, createdAt: true } },
  deliveryAgent: {
    select: {
      id: true,
      name: true,
      deliveryLatitude: true,
      deliveryLongitude: true,
      deliveryLocationUpdatedAt: true
    }
  }
} as const;

type OrderChangedEvent = {
  vendorId: string;
  customerId: string;
  orderId: string;
  deliveryAgentId?: string | null;
  deliveryConfirmed?: boolean;
};

type MessageChangedEvent = {
  orderId: string;
  vendorId: string;
  customerId: string;
  senderId: string;
};
type TypingChangedEvent = { orderId: string; userId: string; isTyping: boolean };

const validTransitions: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  CONFIRMED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.READY, OrderStatus.CANCELLED],
  READY: [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED],
  OUT_FOR_DELIVERY: [],
  DELIVERED: [],
  CANCELLED: []
};

@Injectable()
export class OrdersService {
  private readonly changes = new Subject<OrderChangedEvent>();
  private readonly messageChanges = new Subject<MessageChangedEvent>();
  private readonly typingChanges = new Subject<TypingChangedEvent>();

  constructor(private readonly prisma: PrismaService) {}

  publishCreatedOrders(customerId: string, orders: Array<{ id: string; vendorId: string }>) {
    for (const order of orders) {
      this.changes.next({
        vendorId: order.vendorId,
        customerId,
        orderId: order.id
      });
    }
  }

  async create(customer: AuthUser, input: CreateOrderDto) {
    if (process.env.NODE_ENV === "production") {
      throw new BadRequestException("Direct order placement is disabled. Use a verified payment checkout.");
    }
    if (!input.demoPaymentConfirmed) {
      throw new BadRequestException("Confirm the demo payment before placing your order.");
    }

    const requestedLines = new Map<
      string,
      { productId: string; variantId?: string; quantity: number }
    >();
    for (const line of input.items) {
      const key = `${line.productId}\u0000${line.variantId ?? ""}`;
      const existingLine = requestedLines.get(key);
      requestedLines.set(key, {
        productId: line.productId,
        ...(line.variantId ? { variantId: line.variantId } : {}),
        quantity: (existingLine?.quantity ?? 0) + line.quantity
      });
    }

    const products = await this.prisma.product.findMany({
      where: {
        id: { in: [...new Set([...requestedLines.values()].map((line) => line.productId))] },
        store: { isOpen: true }
      },
      select: {
        id: true,
        name: true,
        price: true,
        storeId: true,
        store: { select: { id: true, vendorId: true } },
        variants: { select: { id: true, name: true, price: true } }
      }
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    const requestedProductIds = new Set(
      [...requestedLines.values()].map((line) => line.productId)
    );
    if (products.length !== requestedProductIds.size) {
      throw new BadRequestException(
        "One or more menu items are unavailable. Refresh the menu and try again."
      );
    }

    const linesByStore = new Map<string, Array<{
      productId: string;
      variantId?: string;
      variantName?: string;
      name: string;
      unitPrice: number;
      quantity: number;
      vendorId: string;
    }>>();
    for (const line of requestedLines.values()) {
      const product = productsById.get(line.productId);
      if (!product) {
        throw new BadRequestException(
          "One or more menu items are unavailable. Refresh the menu and try again."
        );
      }

      const variant = line.variantId
        ? product.variants.find((candidate) => candidate.id === line.variantId)
        : undefined;
      if (
        (product.variants.length > 0 && !variant) ||
        (line.variantId !== undefined && !variant)
      ) {
        throw new BadRequestException(
          "A selected size or portion is no longer available. Refresh the menu and try again."
        );
      }

      const storeLines = linesByStore.get(product.storeId) ?? [];
      storeLines.push({
        productId: product.id,
        ...(variant ? { variantId: variant.id, variantName: variant.name } : {}),
        name: variant ? `${product.name} (${variant.name})` : product.name,
        unitPrice: variant?.price ?? product.price,
        quantity: line.quantity,
        vendorId: product.store.vendorId
      });
      linesByStore.set(product.storeId, storeLines);
    }

    const createdOrders = await this.prisma.$transaction(
      [...linesByStore.entries()].map(([storeId, lines]) => {
        const subtotal = lines.reduce(
          (sum, line) => sum + line.unitPrice * line.quantity,
          0
        );
        const deliveryFee = 3.5;
        return this.prisma.order.create({
          data: {
            customerId: customer.id,
            storeId,
            customerName: input.customerName.trim(),
            deliveryAddress: input.deliveryAddress.trim(),
            subtotal,
            deliveryFee,
            total: subtotal + deliveryFee,
            items: {
              create: lines.map((line) => ({
                productId: line.productId,
                variantName: line.variantName,
                name: line.name,
                unitPrice: line.unitPrice,
                quantity: line.quantity
              }))
            }
          },
          include: orderInclude
        });
      })
    );

    for (const order of createdOrders) {
      const line = linesByStore.get(order.storeId)?.[0];
      if (line) {
        this.changes.next({
          vendorId: line.vendorId,
          customerId: customer.id,
          orderId: order.id
        });
      }
    }
    return createdOrders;
  }

  async listForVendor(vendor: AuthUser) {
    const orders = await this.prisma.order.findMany({
      where: { store: { vendorId: vendor.id } },
      include: {
        ...orderInclude,
        _count: {
          select: {
            messages: {
              where: { senderId: { not: vendor.id }, vendorReadAt: null }
            }
          }
        },
        customer: { select: { id: true, name: true, email: true } }
      },
      orderBy: [{ createdAt: "desc" }]
    });
    return orders.map(({ _count, ...order }) => ({
      ...order,
      unreadMessageCount: _count.messages,
      deliveryAgent: this.visibleDeliveryAgent(order)
    }));
  }

  async listForCustomer(customer: AuthUser) {
    const orders = await this.prisma.order.findMany({
      where: { customerId: customer.id },
      include: {
        ...orderInclude,
        _count: {
          select: {
            messages: {
              where: { senderId: { not: customer.id }, customerReadAt: null }
            }
          }
        }
      },
      orderBy: [{ createdAt: "desc" }],
      take: 50
    });
    return orders.map(({ _count, ...order }) => ({
      ...order,
      unreadMessageCount: _count.messages,
      deliveryAgent: this.visibleDeliveryAgent(order)
    }));
  }

  async listDeliveryAgents(vendor: AuthUser) {
    const store = await this.prisma.store.findUnique({
      where: { vendorId: vendor.id },
      select: { id: true }
    });
    if (!store) throw new NotFoundException("Create your store before assigning delivery agents.");
    return this.prisma.user.findMany({
      where: { role: UserRole.DELIVERY_AGENT },
      select: { id: true, name: true },
      orderBy: { name: "asc" }
    });
  }

  async listForDeliveryAgent(agent: AuthUser) {
    return this.prisma.order.findMany({
      where: { deliveryAgentId: agent.id },
      include: {
        ...orderInclude,
        customer: { select: { id: true, name: true } }
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 100
    });
  }

  async assignDeliveryAgent(
    vendor: AuthUser,
    orderId: string,
    input: AssignDeliveryAgentDto
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, store: { vendorId: vendor.id } },
      select: {
        id: true,
        status: true,
        customerId: true,
        deliveryAgentId: true,
        store: { select: { vendorId: true } }
      }
    });
    if (!order) throw new NotFoundException("Order not found in your store.");
    if (order.status !== OrderStatus.READY && order.status !== OrderStatus.OUT_FOR_DELIVERY) {
      throw new ConflictException("Assign a delivery agent when the order is ready.");
    }
    if (input.agentId) {
      const agent = await this.prisma.user.findFirst({
        where: { id: input.agentId, role: UserRole.DELIVERY_AGENT },
        select: { id: true }
      });
      if (!agent) throw new NotFoundException("Delivery agent not found.");
    }

    const result = await this.prisma.order.updateMany({
      where: {
        id: order.id,
        status: order.status,
        deliveryAgentId: order.deliveryAgentId,
        store: { vendorId: vendor.id }
      },
      data: { deliveryAgentId: input.agentId },
    });
    if (result.count !== 1) {
      throw new ConflictException("The order changed while assigning a courier. Refresh and try again.");
    }

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...orderInclude,
        customer: { select: { id: true, name: true, email: true } }
      }
    });
    this.notifyOrderChanged({
      vendorId: order.store.vendorId,
      customerId: order.customerId,
      orderId: order.id,
      deliveryAgentId: order.deliveryAgentId
    });
    this.notifyOrderChanged({
      vendorId: order.store.vendorId,
      customerId: order.customerId,
      orderId: order.id,
      deliveryAgentId: input.agentId
    });
    return { ...updated, deliveryAgent: this.visibleDeliveryAgent(updated) };
  }

  async updateDeliveryLocation(agent: AuthUser, input: UpdateDeliveryLocationDto) {
    const updatedAt = new Date();
    await this.prisma.user.update({
      where: { id: agent.id },
      data: {
        deliveryLatitude: input.latitude,
        deliveryLongitude: input.longitude,
        deliveryLocationUpdatedAt: updatedAt
      },
      select: { id: true }
    });
    const orders = await this.prisma.order.findMany({
      where: { deliveryAgentId: agent.id, status: OrderStatus.OUT_FOR_DELIVERY },
      select: {
        id: true,
        customerId: true,
        store: { select: { vendorId: true } }
      }
    });
    for (const order of orders) {
      this.changes.next({
        orderId: order.id,
        customerId: order.customerId,
        vendorId: order.store.vendorId
      });
    }
    return { updatedAt: updatedAt.toISOString() };
  }

  async confirmDelivery(customer: AuthUser, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: customer.id },
      select: {
        id: true,
        store: { select: { vendorId: true } }
      }
    });
    if (!order) throw new NotFoundException("Order not found.");

    const result = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        customerId: customer.id,
        status: OrderStatus.OUT_FOR_DELIVERY
      },
      data: { status: OrderStatus.DELIVERED }
    });
    if (result.count !== 1) {
      throw new ConflictException("Only an out-for-delivery order can be confirmed as received.");
    }

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        ...orderInclude,
        customer: { select: { id: true, name: true, email: true } }
      }
    });
    this.notifyOrderChanged({
      orderId: updated.id,
      customerId: updated.customerId,
      vendorId: order.store.vendorId,
      deliveryAgentId: updated.deliveryAgentId,
      deliveryConfirmed: true
    });
    return { ...updated, deliveryAgent: this.visibleDeliveryAgent(updated) };
  }

  async cancel(customer: AuthUser, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: customer.id },
      select: {
        id: true,
        customerId: true,
        deliveryAgentId: true,
        store: { select: { vendorId: true } }
      }
    });
    if (!order) throw new NotFoundException("Order not found.");

    const result = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        customerId: customer.id,
        deliveryAgentId: order.deliveryAgentId,
        status: {
          in: [
            OrderStatus.PENDING,
            OrderStatus.CONFIRMED,
            OrderStatus.PREPARING,
            OrderStatus.READY
          ]
        }
      },
      data: { status: OrderStatus.CANCELLED, deliveryAgentId: null }
    });
    if (result.count !== 1) {
      throw new ConflictException("This order changed. Refresh it and try cancelling again.");
    }

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: orderInclude
    });
    this.notifyOrderChanged({
      orderId: updated.id,
      customerId: order.customerId,
      vendorId: order.store.vendorId,
      deliveryAgentId: order.deliveryAgentId
    });
    return { ...updated, deliveryAgent: this.visibleDeliveryAgent(updated) };
  }

  async createReview(customer: AuthUser, orderId: string, input: CreateReviewDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: customer.id },
      select: { id: true, storeId: true, status: true, review: { select: { id: true } } }
    });
    if (!order) throw new NotFoundException("Order not found.");
    if (order.status !== OrderStatus.DELIVERED) {
      throw new ConflictException("You can review an order after it has been delivered.");
    }
    if (order.review) throw new ConflictException("You have already reviewed this order.");

    return this.prisma.review.create({
      data: {
        orderId: order.id,
        storeId: order.storeId,
        customerId: customer.id,
        rating: input.rating,
        comment: input.comment.trim()
      },
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true
      }
    });
  }

  async listMessages(user: AuthUser, orderId: string) {
    await this.requireOrderParticipant(user, orderId);
    const messages = await this.prisma.orderMessage.findMany({
      where: { orderId },
      select: {
        id: true,
        body: true,
        createdAt: true,
        sender: { select: { id: true, name: true, role: true } }
      },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return messages.reverse();
  }

  async createMessage(user: AuthUser, orderId: string, input: CreateOrderMessageDto) {
    const order = await this.requireOrderParticipant(user, orderId);
    const message = await this.prisma.orderMessage.create({
      data: { orderId, senderId: user.id, body: input.body.trim() },
      select: {
        id: true,
        body: true,
        createdAt: true,
        sender: { select: { id: true, name: true, role: true } }
      }
    });
    this.messageChanges.next({
      orderId,
      vendorId: order.store.vendorId,
      customerId: order.customerId,
      senderId: user.id
    });
    return message;
  }

  async markMessagesRead(user: AuthUser, orderId: string) {
    await this.requireOrderParticipant(user, orderId);
    const readAt = new Date();
    const result = await this.prisma.orderMessage.updateMany({
      where: {
        orderId,
        senderId: { not: user.id },
        ...(user.role === "CUSTOMER" ? { customerReadAt: null } : { vendorReadAt: null })
      },
      data: user.role === "CUSTOMER" ? { customerReadAt: readAt } : { vendorReadAt: readAt }
    });
    return { markedRead: result.count };
  }

  async updateTyping(user: AuthUser, orderId: string, input: { isTyping: boolean }) {
    await this.requireOrderParticipant(user, orderId);
    this.typingChanges.next({ orderId, userId: user.id, isTyping: input.isTyping });
    return { isTyping: input.isTyping };
  }

  async messageEvents(user: AuthUser, orderId: string): Promise<Observable<MessageEvent>> {
    await this.requireOrderParticipant(user, orderId);
    const messages = this.messageChanges.pipe(
      filter((event) => event.orderId === orderId),
      map((event) => ({ type: "message.created", data: { orderId, senderId: event.senderId } }))
    );
    const typing = this.typingChanges.pipe(
      filter((event) => event.orderId === orderId),
      map((event) => ({
        type: "typing.changed",
        data: { userId: event.userId, isTyping: event.isTyping }
      }))
    );
    return merge(messages, typing);
  }

  private async requireOrderParticipant(user: AuthUser, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        OR: [
          { customerId: user.id },
          { store: { vendorId: user.id } }
        ]
      },
      select: { id: true, customerId: true, store: { select: { vendorId: true } } }
    });
    if (!order) throw new NotFoundException("Order not found.");
    return order;
  }

  async updateStatus(vendor: AuthUser, orderId: string, input: UpdateOrderStatusDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, store: { vendorId: vendor.id } },
      include: { store: { select: { vendorId: true } } }
    });
    if (!order) throw new NotFoundException("Order not found in your store.");
    if (!validTransitions[order.status].includes(input.status)) {
      throw new ConflictException(
        `An order cannot move from ${order.status} to ${input.status}.`
      );
    }
    if (input.status === OrderStatus.OUT_FOR_DELIVERY && !order.deliveryAgentId) {
      throw new ConflictException("Assign a delivery agent before sending this order out.");
    }

    const result = await this.prisma.order.updateMany({
      where: {
        id: order.id,
        status: order.status,
        store: { vendorId: vendor.id }
      },
      data: { status: input.status },
    });
    if (result.count !== 1) {
      throw new ConflictException("The order changed while you were updating it. Refresh and try again.");
    }

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...orderInclude,
        customer: { select: { id: true, name: true, email: true } }
      }
    });
    this.changes.next({
      vendorId: vendor.id,
      customerId: updated.customerId,
      orderId: updated.id,
      deliveryAgentId: updated.deliveryAgentId
    });
    return { ...updated, deliveryAgent: this.visibleDeliveryAgent(updated) };
  }

  private notifyOrderChanged(event: OrderChangedEvent) {
    this.changes.next(event);
  }

  private visibleDeliveryAgent<T extends {
    status: OrderStatus;
    deliveryAgent: {
      id: string;
      name: string;
      deliveryLatitude: number | null;
      deliveryLongitude: number | null;
      deliveryLocationUpdatedAt: Date | null;
    } | null;
  }>(order: T) {
    if (!order.deliveryAgent || order.status !== OrderStatus.OUT_FOR_DELIVERY) {
      return order.deliveryAgent
        ? {
            ...order.deliveryAgent,
            deliveryLatitude: null,
            deliveryLongitude: null,
            deliveryLocationUpdatedAt: null
          }
        : null;
    }
    return order.deliveryAgent;
  }

  eventsForVendor(vendorId: string): Observable<MessageEvent> {
    const orders = this.changes.pipe(
      filter((event) => event.vendorId === vendorId),
      map((event) => ({
        type: event.deliveryConfirmed ? "delivery.confirmed" : "order.updated",
        data: { orderId: event.orderId }
      }))
    );
    const messages = this.messageChanges.pipe(
      filter((event) => event.vendorId === vendorId && event.senderId !== vendorId),
      map((event) => ({ type: "message.created", data: { orderId: event.orderId } }))
    );
    return merge(orders, messages);
  }

  eventsForCustomer(customerId: string): Observable<MessageEvent> {
    const orders = this.changes.pipe(
      filter((event) => event.customerId === customerId),
      map((event) => ({
        type: "order.updated",
        data: { orderId: event.orderId }
      }))
    );
    const messages = this.messageChanges.pipe(
      filter((event) => event.customerId === customerId && event.senderId !== customerId),
      map((event) => ({ type: "message.created", data: { orderId: event.orderId } }))
    );
    return merge(orders, messages);
  }

  eventsForDeliveryAgent(agentId: string): Observable<MessageEvent> {
    return this.changes.pipe(
      filter((event) => event.deliveryAgentId === agentId),
      map((event) => ({
        type: "order.updated",
        data: { orderId: event.orderId }
      }))
    );
  }
}
