import { z } from "zod";

const trimmedText = (min: number, max: number, label: string) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters.`).max(max, `${label} must be ${max} characters or fewer.`);

export const authSchema = z.object({
  name: trimmedText(2, 80, "Name").optional(),
  email: z.string().trim().email("Enter a valid email address.").max(254, "Email address is too long."),
  password: z.string().min(1, "Enter your password.").max(72, "Password must be 72 characters or fewer.")
});

export const registrationPasswordSchema = z.string()
  .min(10, "Password must be at least 10 characters.")
  .max(72, "Password must be 72 characters or fewer.");

export const checkoutSchema = z.object({
  customerName: trimmedText(2, 80, "Name"),
  deliveryAddress: trimmedText(5, 300, "Delivery address")
});

export const barcodeSchema = z.string().trim().regex(/^\d{8,14}$/, "Enter a product barcode with 8 to 14 digits.");

const imageFileSchema = (label: string) => z.custom<File>(
  (file) =>
    typeof File !== "undefined" &&
    file instanceof File &&
    ["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
    file.size <= 5 * 1024 * 1024,
  { message: `Choose a ${label} JPG, PNG or WebP image smaller than 5 MB.` }
);

export const nutritionPhotoSchema = imageFileSchema("meal photo");
export const productPhotoSchema = imageFileSchema("food photo");
export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: trimmedText(5, 1000, "Review")
});

export const contactSchema = z.object({
  name: trimmedText(2, 80, "Name"),
  email: z.string().trim().email("Enter a valid email address.").max(254, "Email address is too long."),
  message: trimmedText(10, 1200, "Message")
});

export const marketplaceSearchSchema = z.string().max(80, "Search is limited to 80 characters.");

export const verificationCodeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code.");

export const orderMessageSchema = trimmedText(1, 2000, "Message");

export const createStoreSchema = z.object({
  name: trimmedText(2, 60, "Store name"),
  tagline: trimmedText(2, 80, "Tagline"),
  cuisine: trimmedText(2, 40, "Cuisine"),
  description: trimmedText(10, 500, "About your kitchen"),
  location: trimmedText(2, 100, "Neighborhood"),
  currency: z.enum(["USD", "GBP", "EUR", "NGN", "GHS", "KES", "CAD", "AUD"]),
  whatsappNumber: z.string().trim().refine(
    (value) => value === "" || /^\+[1-9]\d{7,14}$/.test(value),
    "Enter a WhatsApp number in international format."
  )
});

export const storeContactSchema = z.object({
  currency: z.enum(["USD", "GBP", "EUR", "NGN", "GHS", "KES", "CAD", "AUD"]),
  whatsappNumber: z.string().trim().refine(
    (value) => value === "" || /^\+[1-9]\d{7,14}$/.test(value),
    "Enter a WhatsApp number in international format."
  )
});

const productVariantSchema = z.object({
  id: z.string().optional(),
  name: trimmedText(2, 40, "Size or portion name"),
  price: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid price.").transform(Number).pipe(z.number().min(0.01).max(10000))
});

export const productSchema = z.object({
  name: trimmedText(2, 80, "Dish name"),
  description: trimmedText(5, 300, "Description"),
  price: z.string(),
  category: trimmedText(2, 40, "Category"),
  image: z.string().trim().max(500, "Image URL is too long.").refine(
    (value) => value === "" ||
      /^https:\/\/\S+$/i.test(value) ||
      /^\/uploads\/product-images\/[0-9a-f-]+\.(jpg|jpeg|png|webp)$/i.test(value),
    "Use a secure image URL or a Savor-uploaded image."
  ),
  variants: z.array(productVariantSchema).max(20, "Add no more than 20 sizes or portions.")
}).superRefine((product, context) => {
  if (product.variants.length === 0) {
    const price = Number(product.price);
    if (!Number.isFinite(price) || price < 0.01 || price > 10000 || !/^\d+(?:\.\d{1,2})?$/.test(product.price)) {
      context.addIssue({ code: "custom", path: ["price"], message: "Enter a valid price greater than zero." });
    }
  }
  const names = product.variants.map((variant) => variant.name.toLocaleLowerCase());
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", path: ["variants"], message: "Size or portion names must be unique." });
  }
});
