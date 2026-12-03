export type VendorProductVariant = {
  id: string;
  name: string;
  price: number;
};

export type VendorProduct = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  variants?: VendorProductVariant[];
};

export type VendorProductCartItem = Omit<VendorProduct, "variants"> & {
  productId: string;
  variantId?: string;
  variantName?: string;
};

export function productCartItems(product: VendorProduct): VendorProductCartItem[] {
  const { variants, ...details } = product;
  if (!variants?.length) return [{ ...details, productId: product.id }];

  return [
    {
      ...details,
      id: product.id,
      productId: product.id,
      variantId: variants[0].id,
      variantName: variants[0].name,
      price: variants[0].price
    },
    ...variants.map((variant) => ({
      ...details,
      id: `${product.id}::${variant.id}`,
      productId: product.id,
      variantId: variant.id,
      variantName: variant.name,
      price: variant.price
    }))
  ];
}

export type VendorStoreReview = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  customer: { name: string };
};

export type VendorStore = {
  id: string;
  name: string;
  tagline: string;
  cuisine: string;
  description: string;
  location: string;
  currency: string;
  latitude?: number | null;
  longitude?: number | null;
  whatsappNumber?: string | null;
  reviews?: VendorStoreReview[];
  _count?: { reviews: number };
  distanceMiles?: number | null;
  isOpen: boolean;
  products: VendorProduct[];
};
