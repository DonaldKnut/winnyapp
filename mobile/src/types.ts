export type UserRole = "CUSTOMER" | "VENDOR" | "DELIVERY_AGENT";

export type Account = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export type ProductVariant = {
  id: string;
  name: string;
  price: number;
};

export type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  variants: ProductVariant[];
};

export type Store = {
  id: string;
  name: string;
  tagline: string;
  cuisine: string;
  description: string;
  location: string;
  currency: string;
  whatsappNumber: string | null;
  isOpen: boolean;
  products: Product[];
  reviews?: StoreReview[];
  distanceMiles?: number | null;
  _count: { reviews: number };
};

export type StoreReview = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  customer: { name: string };
};

export type CustomerReview = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
};

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type Order = {
  id: string;
  unreadMessageCount: number;
  status: OrderStatus;
  customerName: string;
  deliveryAddress: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  store: {
    id: string;
    name: string;
    currency: string;
    whatsappNumber: string | null;
    reviews?: StoreReview[];
  };
  items: Array<{ id: string; name: string; unitPrice: number; quantity: number }>;
  deliveryAgent: {
    id: string;
    name: string;
    deliveryLatitude: number | null;
    deliveryLongitude: number | null;
    deliveryLocationUpdatedAt: string | null;
  } | null;
  review: CustomerReview | null;
};

export type OrderMessage = {
  id: string;
  body: string;
  createdAt: string;
  sender: { id: string; name: string; role: "CUSTOMER" | "VENDOR" };
};

export type NutritionResult = {
  isFood: boolean;
  name: string;
  brand: string | null;
  servingSize: string;
  foodItems: Array<{
    name: string;
    portionGrams: number;
    caloriesKcal: number | null;
    source: "usda" | "photo-estimate";
  }>;
  caloriesKcal: number | null;
  energyKj: number | null;
  proteinG: number | null;
  carbohydratesG: number | null;
  fatG: number | null;
  fiberG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
  source: "photo-estimate" | "usda" | "barcode-label";
  confidence: "estimated" | "database" | "label";
  notes: string;
};
