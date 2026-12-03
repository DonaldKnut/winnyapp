import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import type { CreateProductDto } from "./dto/create-product.dto";
import type { CreateStoreDto } from "./dto/create-store.dto";
import type { UpdateProductDto } from "./dto/update-product.dto";
import type { UpdateStoreLocationDto } from "./dto/update-store-location.dto";
import type { UpdateStoreContactDto } from "./dto/update-store-contact.dto";

const productSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  category: true,
  image: true,
  variants: {
    select: { id: true, name: true, price: true },
    orderBy: { createdAt: "asc" as const }
  }
} as const;

const publicStoreSelect = {
  id: true,
  name: true,
  tagline: true,
  cuisine: true,
  description: true,
  location: true,
  currency: true,
  whatsappNumber: true,
  isOpen: true,
  reviews: {
    select: {
      id: true,
      rating: true,
      comment: true,
      createdAt: true,
      customer: { select: { name: true } }
    },
    orderBy: { createdAt: "desc" as const },
    take: 2
  },
  _count: { select: { reviews: true } },
  products: {
    orderBy: { createdAt: "desc" as const },
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      category: true,
      image: true,
      variants: {
        select: { id: true, name: true, price: true },
        orderBy: { createdAt: "asc" as const }
      }
    }
  }
} as const;

const vendorStoreSelect = {
  ...publicStoreSelect,
  latitude: true,
  longitude: true
} as const;

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  async listOpen(latitude?: number, longitude?: number) {
    if (latitude === undefined || longitude === undefined) {
      return this.prisma.store.findMany({
        where: { isOpen: true },
        select: publicStoreSelect,
        orderBy: { createdAt: "desc" }
      });
    }

    const stores = await this.prisma.store.findMany({
      where: { isOpen: true },
      select: vendorStoreSelect,
      orderBy: { createdAt: "desc" }
    });

    const distanceMiles = (storeLatitude: number, storeLongitude: number) => {
      const toRadians = (degrees: number) => degrees * Math.PI / 180;
      const latitudeDelta = toRadians(storeLatitude - latitude);
      const longitudeDelta = toRadians(storeLongitude - longitude);
      const a =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(toRadians(latitude)) *
          Math.cos(toRadians(storeLatitude)) *
          Math.sin(longitudeDelta / 2) ** 2;
      return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    return stores
      .map(({ latitude: storeLatitude, longitude: storeLongitude, ...store }) => ({
        ...store,
        distanceMiles:
          storeLatitude === null || storeLongitude === null
            ? null
            : Math.round(distanceMiles(storeLatitude, storeLongitude) * 10) / 10
      }))
      .sort((first, second) => {
        if (first.distanceMiles === null) return second.distanceMiles === null ? 0 : 1;
        if (second.distanceMiles === null) return -1;
        return first.distanceMiles - second.distanceMiles;
      });
  }

  async findMyStore(user: AuthUser) {
    const store = await this.prisma.store.findUnique({
      where: { vendorId: user.id },
      select: vendorStoreSelect
    });
    if (!store) throw new NotFoundException("Create your store to continue.");
    return store;
  }

  async listReviews(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: {
        reviews: {
          where: { storeId },
          select: {
            id: true,
            rating: true,
            comment: true,
            createdAt: true,
            customer: { select: { name: true } }
          },
          orderBy: { createdAt: "desc" },
          take: 50
        }
      }
    });
    if (!store) throw new NotFoundException("Store not found.");
    return store.reviews;
  }

  async create(user: AuthUser, input: CreateStoreDto) {
    const existing = await this.prisma.store.findUnique({
      where: { vendorId: user.id },
      select: { id: true }
    });
    if (existing) throw new ConflictException("Your account already has a store.");
    return this.prisma.store.create({
      data: {
        ...input,
        vendorId: user.id
      },
      select: vendorStoreSelect
    });
  }

  async setOpen(user: AuthUser, isOpen: boolean) {
    const store = await this.findMyStore(user);
    return this.prisma.store.update({
      where: { id: store.id },
      data: { isOpen },
      select: vendorStoreSelect
    });
  }

  async updateLocation(user: AuthUser, input: UpdateStoreLocationDto) {
    const store = await this.findMyStore(user);
    return this.prisma.store.update({
      where: { id: store.id },
      data: { latitude: input.latitude, longitude: input.longitude },
      select: vendorStoreSelect
    });
  }

  async updateContact(user: AuthUser, input: UpdateStoreContactDto) {
    const store = await this.findMyStore(user);
    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        ...(input.whatsappNumber !== undefined
          ? { whatsappNumber: input.whatsappNumber?.trim() || null }
          : {}),
        ...(input.currency ? { currency: input.currency } : {})
      },
      select: vendorStoreSelect
    });
  }

  async addProduct(user: AuthUser, input: CreateProductDto) {
    const store = await this.findMyStore(user);
    const variants = this.normalizeVariants(input.variants);
    return this.prisma.product.create({
      data: {
        name: input.name,
        description: input.description,
        price: input.price,
        category: input.category,
        image: input.image,
        storeId: store.id,
        ...(variants ? {
          variants: {
            create: variants.map(({ name, price }) => ({ name, price }))
          }
        } : {})
      },
      select: productSelect
    });
  }

  async updateProduct(user: AuthUser, productId: string, input: UpdateProductDto) {
    const store = await this.findMyStore(user);
    const variants = this.normalizeVariants(input.variants);
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, storeId: store.id },
      select: { id: true, variants: { select: { id: true } } }
    });
    if (!existing) throw new NotFoundException("Menu item not found in your store.");

    const productData = {
      name: input.name,
      description: input.description,
      price: input.price,
      category: input.category,
      image: input.image
    };
    if (variants === undefined) {
      return this.prisma.product.update({
        where: { id: existing.id },
        data: productData,
        select: productSelect
      });
    }

    const requestedIds = variants.flatMap((variant) => variant.id ? [variant.id] : []);
    if (new Set(requestedIds).size !== requestedIds.length) {
      throw new BadRequestException("Each size or portion must be unique.");
    }
    const existingIds = new Set(existing.variants.map((variant) => variant.id));
    if (requestedIds.some((id) => !existingIds.has(id))) {
      throw new BadRequestException("One or more size or portion choices do not belong to this menu item.");
    }

    return this.prisma.$transaction(async (transaction) => {
      await transaction.product.update({
        where: { id: existing.id },
        data: productData
      });
      await transaction.productVariant.deleteMany({
        where: {
          productId: existing.id,
          ...(requestedIds.length ? { id: { notIn: requestedIds } } : {})
        }
      });
      for (const variant of variants) {
        if (variant.id) {
          await transaction.productVariant.update({
            where: { id: variant.id },
            data: { name: variant.name, price: variant.price }
          });
        } else {
          await transaction.productVariant.create({
            data: {
              name: variant.name,
              price: variant.price,
              productId: existing.id
            }
          });
        }
      }
      return transaction.product.findUniqueOrThrow({
        where: { id: existing.id },
        select: productSelect
      });
    });
  }

  async uploadProductImage(user: AuthUser, file: Express.Multer.File) {
    await this.findMyStore(user);
    const buffer = file.buffer;
    let extension: string;
    let expectedMimeType: string;

    if (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) {
      extension = "png";
      expectedMimeType = "image/png";
    } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      extension = "jpg";
      expectedMimeType = "image/jpeg";
    } else if (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
      extension = "webp";
      expectedMimeType = "image/webp";
    } else {
      throw new BadRequestException("Upload a valid JPEG, PNG, or WebP image.");
    }

    if (file.mimetype !== expectedMimeType) {
      throw new BadRequestException("The selected image file type could not be verified.");
    }

    const filename = `${randomUUID()}.${extension}`;
    const directory = resolve(__dirname, "../../uploads/product-images");
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, filename), buffer, { flag: "wx" });
    return { image: `/uploads/product-images/${filename}` };
  }

  async removeProduct(user: AuthUser, productId: string) {
    const store = await this.findMyStore(user);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, storeId: store.id },
      select: { id: true }
    });
    if (!product) throw new NotFoundException("Menu item not found in your store.");
    await this.prisma.product.delete({ where: { id: product.id } });
    return { message: "Menu item removed." };
  }

  private normalizeVariants(
    variants: CreateProductDto["variants"] | UpdateProductDto["variants"]
  ) {
    if (variants === undefined) return undefined;
    const normalized = variants.map(({ id, name, price }) => ({
      ...(id ? { id } : {}),
      name: name.trim(),
      price
    }));
    const names = normalized.map(({ name }) => name.toLocaleLowerCase());
    if (normalized.some(({ name }) => name.length < 2) || new Set(names).size !== names.length) {
      throw new BadRequestException("Size or portion names must be at least 2 characters and unique.");
    }
    return normalized;
  }
}
