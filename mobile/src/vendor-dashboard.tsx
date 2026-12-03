import { MaterialIcons } from "@react-native-vector-icons/material-icons";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { API_ORIGIN, ApiError, apiRequest } from "./api";
import { formatMoney, mobileCurrencies } from "./currency";
import OrderChat from "./order-chat";
import type { Order, OrderStatus, Product, ProductVariant, Store } from "./types";
import { getMenuSuggestions } from "../../lib/menu-suggestions";

type DeliveryAgent = { id: string; name: string };
type ProductVariantInput = { name: string; price: string };
type Props = {
  participantId: string;
  orders: Order[];
  agents: DeliveryAgent[];
  assigningOrder: string;
  onReload: () => void;
  onStatus: (order: Order, status: OrderStatus) => void;
  onAssign: (order: Order, agentId: string | null) => void;
  onStoreUpdated: () => void;
};

const categories = ["Bowls", "Burgers", "Pizza", "Salads", "Desserts", "Drinks", "Sides"];
const fallbackImage =
  "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85";
const statuses: Record<OrderStatus, string> = {
  PENDING: "Awaiting confirmation",
  CONFIRMED: "Confirmed",
  PREPARING: "Being prepared",
  READY: "Ready for delivery",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};
const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "PREPARING",
  PREPARING: "READY",
  READY: "OUT_FOR_DELIVERY"
};

function Field({
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
  editable = true,
  compact = false,
  maxLength
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: "default" | "decimal-pad" | "phone-pad";
  editable?: boolean;
  compact?: boolean;
  maxLength?: number;
}) {
  return (
    <TextInput
      style={[styles.field, compact && styles.compactField, multiline && styles.multilineField]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#96998f"
      multiline={multiline}
      keyboardType={keyboardType}
      editable={editable}
      maxLength={maxLength}
      autoCapitalize={placeholder.toLowerCase().includes("url") ? "none" : "sentences"}
      textAlignVertical={multiline ? "top" : "center"}
    />
  );
}

function ActionButton({
  title,
  onPress,
  disabled = false,
  secondary = false
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
        pressed && !disabled && styles.pressedButton
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
    </Pressable>
  );
}

function CurrencyPicker({
  value,
  onChange
}: {
  value: string;
  onChange: (currency: string) => void;
}) {
  return (
    <View style={styles.currencyPicker}>
      {mobileCurrencies.map((currency) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: value === currency }}
          key={currency}
          onPress={() => onChange(currency)}
          style={[styles.categoryChip, value === currency && styles.selectedCategory]}
        >
          <Text style={[styles.categoryText, value === currency && styles.selectedCategoryText]}>
            {currency}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function VendorDashboard({
  participantId,
  orders,
  agents,
  assigningOrder,
  onReload,
  onStatus,
  onAssign,
  onStoreUpdated
}: Props) {
  const [store, setStore] = useState<Store | null>(null);
  const [storeLoading, setStoreLoading] = useState(true);
  const [savingStore, setSavingStore] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [error, setError] = useState("");
  const [contactNotice, setContactNotice] = useState("");
  const [storeName, setStoreName] = useState("");
  const [tagline, setTagline] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [storeDescription, setStoreDescription] = useState("");
  const [location, setLocation] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [storeCurrency, setStoreCurrency] = useState("USD");
  const [productName, setProductName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productVariants, setProductVariants] = useState<ProductVariantInput[]>([]);
  const [productCategory, setProductCategory] = useState(categories[0]);
  const [productImage, setProductImage] = useState("");
  const [productImageAsset, setProductImageAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);

  const loadStore = useCallback(async () => {
    setStoreLoading(true);
    try {
      const currentStore = await apiRequest<Store>("/stores/me");
      setStore(currentStore);
      setWhatsappNumber(currentStore.whatsappNumber ?? "");
      setStoreCurrency(currentStore.currency);
      setError("");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setStore(null);
        setError("");
      } else {
        setError(cause instanceof Error ? cause.message : "Could not load your store.");
      }
    } finally {
      setStoreLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

  async function createStore() {
    setSavingStore(true);
    setError("");
    try {
      const created = await apiRequest<Store>("/stores", {
        method: "POST",
        body: JSON.stringify({
          name: storeName.trim(),
          tagline: tagline.trim(),
          cuisine: cuisine.trim(),
          description: storeDescription.trim(),
          location: location.trim(),
          currency: storeCurrency,
          ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {})
        })
      });
      setStore(created);
      setStoreCurrency(created.currency);
      setWhatsappNumber(created.whatsappNumber ?? "");
      onStoreUpdated();
      onReload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create your store.");
    } finally {
      setSavingStore(false);
    }
  }

  async function addMenuItem() {
    if (!store) return;
    const variants = productVariants.map((variant) => ({
      name: variant.name.trim(),
      price: Number(variant.price)
    }));
    const variantNames = variants.map((variant) => variant.name.toLocaleLowerCase());
    if (
      variants.length > 20 ||
      variants.some((variant) =>
        variant.name.length < 2 ||
        variant.name.length > 40 ||
        !Number.isFinite(variant.price) ||
        variant.price <= 0 ||
        variant.price > 10000
      ) ||
      new Set(variantNames).size !== variantNames.length
    ) {
      setError("Enter a unique size or portion name and a valid price for each choice.");
      return;
    }
    const price = variants.length
      ? Math.min(...variants.map((variant) => variant.price))
      : Number(productPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setError("Enter a valid price greater than zero.");
      return;
    }
    setSavingProduct(true);
    setError("");
    try {
      let image = productImage.trim() || fallbackImage;
      if (productImageAsset) {
        const file = new File(productImageAsset.uri);
        if (!file.exists || !file.size) {
          throw new Error("Could not read the selected food photo. Choose it again.");
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error("Food photos must be 5 MB or smaller.");
        }
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          throw new Error("Choose a JPEG, PNG, or WebP food photo.");
        }
        const formData = new FormData();
        formData.append("image", file, productImageAsset.fileName ?? "menu-photo.jpg");
        const uploaded = await apiRequest<{ image: string }>("/stores/me/products/image", {
          method: "POST",
          body: formData
        });
        image = uploaded.image;
      }
      const product = await apiRequest<Product>("/stores/me/products", {
        method: "POST",
        body: JSON.stringify({
          name: productName.trim(),
          description: productDescription.trim(),
          price,
          category: productCategory,
          image,
          variants
        })
      });
      setStore((current) =>
        current ? { ...current, products: [product, ...current.products] } : current
      );
      setProductName("");
      setProductDescription("");
      setProductPrice("");
      setProductVariants([]);
      setProductImage("");
      setProductImageAsset(null);
      setShowProductForm(false);
      onStoreUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this menu item.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function saveWhatsAppContact() {
    const number = whatsappNumber.trim();
    if (number && !/^\+[1-9]\d{7,14}$/.test(number)) {
      setError("Enter a WhatsApp number in international format, for example +14155552671.");
      return;
    }
    setSavingContact(true);
    setError("");
    setContactNotice("");
    try {
      const updated = await apiRequest<Store>("/stores/me/contact", {
        method: "PATCH",
        body: JSON.stringify({ whatsappNumber: number || null, currency: storeCurrency })
      });
      setStore(updated);
      setStoreCurrency(updated.currency);
      setWhatsappNumber(updated.whatsappNumber ?? "");
      setContactNotice(updated.whatsappNumber
        ? "Store settings saved. Customers can now reach your kitchen on WhatsApp."
        : "Store settings saved.");
      onStoreUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your WhatsApp contact.");
    } finally {
      setSavingContact(false);
    }
  }

  async function chooseProductPhoto() {
    setError("");
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Allow photo-library access to choose a menu photo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85
      });
      if (!result.canceled) {
        setProductImageAsset(result.assets[0]);
        setProductImage("");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open your photos.");
    }
  }

  async function toggleStoreStatus() {
    if (!store) return;
    setError("");
    try {
      setStore(await apiRequest<Store>(
        `/stores/me/status?open=${String(!store.isOpen)}`,
        { method: "POST" }
      ));
      onStoreUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your store status.");
    }
  }

  if (storeLoading) {
    return <ActivityIndicator style={styles.loading} color={colors.green} />;
  }

  if (!store) {
    return (
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={storeLoading} onRefresh={() => void loadStore()} tintColor={colors.green} />}
      >
        <Text style={styles.eyebrow}>YOUR VENDOR WORKSPACE</Text>
        <Text style={styles.title}>Create your kitchen.</Text>
        <Text style={styles.muted}>Set up your store profile first. You can add as many menu items as you need afterward.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Store details</Text>
          <Field value={storeName} onChangeText={setStoreName} placeholder="Store name" />
          <Field value={tagline} onChangeText={setTagline} placeholder="Short tagline" />
          <Field value={cuisine} onChangeText={setCuisine} placeholder="Cuisine (for example, Italian)" />
          <Field value={storeDescription} onChangeText={setStoreDescription} placeholder="Tell customers about your kitchen" multiline />
          <Field value={location} onChangeText={setLocation} placeholder="Address or neighborhood" />
          <Field value={whatsappNumber} onChangeText={setWhatsappNumber} placeholder="WhatsApp number (optional, +14155552671)" keyboardType="phone-pad" maxLength={16} />
          <Text style={styles.fieldLabel}>STORE CURRENCY</Text>
          <CurrencyPicker value={storeCurrency} onChange={setStoreCurrency} />
          <ActionButton
            title={savingStore ? "Creating your store..." : "Create store"}
            onPress={() => void createStore()}
            disabled={savingStore}
          />
        </View>
      </ScrollView>
    );
  }

  const pendingOrders = orders.filter((order) => order.status === "PENDING").length;
  const activeOrders = orders.filter((order) =>
    ["PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY"].includes(order.status)
  ).length;
  const sales = orders
    .filter((order) => order.status !== "CANCELLED")
    .reduce((sum, order) => sum + order.subtotal, 0);

  return (
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={storeLoading}
          onRefresh={() => {
            void loadStore();
            onReload();
          }}
          tintColor={colors.green}
        />
      }
    >
      <View style={styles.headingRow}>
        <View style={styles.flexOne}>
          <Text style={styles.eyebrow}>YOUR VENDOR WORKSPACE</Text>
          <Text style={styles.title}>{store.name}</Text>
          <Text style={styles.muted}>{store.tagline}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={store.isOpen ? "Close store" : "Open store"}
          onPress={() => void toggleStoreStatus()}
          style={[styles.statusBadge, store.isOpen ? styles.openBadge : styles.closedBadge]}
        >
          <Text style={[styles.statusText, !store.isOpen && styles.closedText]}>
            {store.isOpen ? "OPEN" : "CLOSED"}
          </Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {contactNotice ? <Text style={styles.successBanner}>{contactNotice}</Text> : null}

      <View style={styles.metrics}>
        <Metric label="Pending" value={String(pendingOrders)} icon="schedule" />
        <Metric label="Active orders" value={String(activeOrders)} icon="receipt-long" />
        <Metric label="Menu items" value={String(store.products.length)} icon="restaurant-menu" />
      </View>
      <View style={styles.salesCard}>
        <Text style={styles.eyebrow}>ORDER SALES</Text>
        <Text style={styles.salesAmount}>{formatMoney(sales, store.currency)}</Text>
        <Text style={styles.helper}>Based on non-cancelled orders loaded on this device.</Text>
      </View>

      <View style={styles.contactCard}>
        <View style={styles.contactHeading}>
          <MaterialIcons name="forum" size={20} color="#28773d" />
          <View style={styles.flexOne}>
            <Text style={styles.sectionTitle}>WhatsApp contact</Text>
            <Text style={styles.helper}>Customers can reach you directly from their orders.</Text>
          </View>
        </View>
        <Field
          value={whatsappNumber}
          onChangeText={setWhatsappNumber}
          placeholder="International format, e.g. +14155552671"
          keyboardType="phone-pad"
          maxLength={16}
        />
        <Text style={styles.fieldLabel}>STORE CURRENCY</Text>
        <CurrencyPicker value={storeCurrency} onChange={setStoreCurrency} />
        <ActionButton
          title={savingContact ? "Saving settings..." : "Save store settings"}
          onPress={() => void saveWhatsAppContact()}
          disabled={savingContact}
          secondary
        />
      </View>

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>Your menu</Text>
          <Text style={styles.helper}>Add dishes whenever you are ready.</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowProductForm((visible) => !visible)}
          style={styles.addButton}
        >
          <MaterialIcons name={showProductForm ? "close" : "add"} size={20} color="white" />
        </Pressable>
      </View>

      {showProductForm ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Add a menu item</Text>
          <Field value={productName} onChangeText={setProductName} placeholder="Dish name" maxLength={80} />
          <Field value={productDescription} onChangeText={setProductDescription} placeholder="Description" multiline maxLength={300} />
          <Field
            value={productVariants.length
              ? String(Math.min(...productVariants.map((variant) => Number(variant.price) || 0)) || "")
              : productPrice}
            onChangeText={setProductPrice}
            placeholder={productVariants.length ? "Starting price" : `Price (${store.currency})`}
            keyboardType="decimal-pad"
            editable={!productVariants.length}
          />
          <Field
            value={productImage}
            onChangeText={(value) => {
              setProductImage(value);
              setProductImageAsset(null);
            }}
            placeholder="Image URL (optional)"
          />
          <ActionButton
            title={productImageAsset ? "Choose a different photo" : "Upload food photo"}
            onPress={() => void chooseProductPhoto()}
            secondary
          />
          {productImageAsset ? (
            <View style={styles.photoPreview}>
              <Image source={{ uri: productImageAsset.uri }} style={styles.photoPreviewImage} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove selected food photo"
                onPress={() => setProductImageAsset(null)}
                style={styles.removePhotoButton}
              >
                <MaterialIcons name="close" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.fieldLabel}>CATEGORY</Text>
          <View style={styles.categories}>
            {categories.map((category) => (
              <Pressable
                key={category}
                onPress={() => setProductCategory(category)}
                style={[styles.categoryChip, category === productCategory && styles.selectedCategory]}
              >
                <Text style={[styles.categoryText, category === productCategory && styles.selectedCategoryText]}>
                  {category}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.suggestionsCard}>
            <Text style={styles.fieldLabel}>QUICK IDEAS · TAP TO FILL</Text>
            <View style={styles.categories}>
              {getMenuSuggestions(productCategory).map((suggestion) => (
                <Pressable
                  accessibilityRole="button"
                  key={suggestion.name}
                  onPress={() => {
                    setProductName(suggestion.name);
                    setProductDescription(suggestion.description);
                  }}
                  style={styles.suggestionChip}
                >
                  <Text style={styles.suggestionText}>{suggestion.name}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.variantHeading}>
            <View style={styles.flexOne}>
              <Text style={styles.fieldLabel}>SIZES OR PORTIONS · OPTIONAL</Text>
              <Text style={styles.helper}>Offer choices such as half/full or small/large.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setProductVariants((current) =>
                current.length < 20 ? [...current, { name: "", price: "" }] : current
              )}
              disabled={productVariants.length >= 20}
              style={[styles.addVariantButton, productVariants.length >= 20 && styles.disabledButton]}
            >
              <MaterialIcons name="add" size={18} color="white" />
              <Text style={styles.addVariantText}>Add</Text>
            </Pressable>
          </View>
          {productVariants.map((variant, index) => (
            <View style={styles.variantRow} key={index}>
              <View style={styles.variantFields}>
                <Field
                  value={variant.name}
                  onChangeText={(name) => setProductVariants((current) =>
                    current.map((item, itemIndex) => itemIndex === index ? { ...item, name } : item)
                  )}
                  placeholder="Size or portion"
                  compact
                  maxLength={40}
                />
                <Field
                  value={variant.price}
                  onChangeText={(price) => setProductVariants((current) =>
                    current.map((item, itemIndex) => itemIndex === index ? { ...item, price } : item)
                  )}
                  placeholder="Price"
                  keyboardType="decimal-pad"
                  compact
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove size or portion ${index + 1}`}
                onPress={() => setProductVariants((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                style={styles.removeVariantButton}
              >
                <MaterialIcons name="close" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ))}
          <ActionButton
            title={savingProduct ? "Adding menu item..." : "Save menu item"}
            onPress={() => void addMenuItem()}
            disabled={savingProduct}
          />
        </View>
      ) : null}

      {store.products.length ? store.products.map((product) => (
        <View key={product.id} style={styles.menuItem}>
          <Image source={{ uri: product.image.startsWith("http") ? product.image : `${API_ORIGIN}${product.image}` }} style={styles.menuImage} />
          <View style={styles.flexOne}>
            <Text style={styles.menuItemName}>{product.name}</Text>
            <Text style={styles.helper}>{product.category} · {product.description}</Text>
            {product.variants.length ? (
              <View style={styles.variantBadges}>
                {product.variants.map((variant: ProductVariant) => (
                  <Text key={variant.id} style={styles.variantBadge}>
                    {variant.name} · {formatMoney(variant.price, store.currency)}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
          <Text style={styles.menuPrice}>{product.variants.length ? "From " : ""}{formatMoney(product.price, store.currency)}</Text>
        </View>
      )) : (
        <View style={styles.empty}>
          <MaterialIcons name="restaurant-menu" size={25} color={colors.green} />
          <Text style={styles.emptyTitle}>Your menu is waiting</Text>
          <Text style={styles.helper}>Add your first dish when you are ready.</Text>
        </View>
      )}

      <View style={styles.ordersHeading}>
        <Text style={styles.sectionTitle}>Order board</Text>
        <Pressable accessibilityRole="button" onPress={onReload}>
          <MaterialIcons name="refresh" size={21} color={colors.green} />
        </Pressable>
      </View>
      {orders.length ? orders.map((order) => (
        <View key={order.id} style={styles.orderCard}>
          <View style={styles.orderHeading}>
            <View style={styles.flexOne}>
              <Text style={styles.orderId}>ORDER {order.id.slice(-8).toUpperCase()}</Text>
              <Text style={styles.sectionTitle}>{order.customerName}</Text>
            </View>
            <Text style={styles.orderStatus}>{statuses[order.status]}</Text>
          </View>
          <Text style={styles.helper}>{order.deliveryAddress}</Text>
          <View style={styles.orderItems}>
            {order.items.map((item) => (
              <Text key={item.id} style={styles.orderItem}>{item.quantity} × {item.name}</Text>
            ))}
          </View>
          <Text style={styles.orderTotal}>Order total · {formatMoney(order.total, order.store.currency)}</Text>
          {order.status === "READY" || order.status === "OUT_FOR_DELIVERY" ? (
            <View style={styles.assignment}>
              <Text style={styles.fieldLabel}>ASSIGN A COURIER</Text>
              {agents.length ? agents.map((agent) => (
                <Pressable
                  accessibilityRole="button"
                  key={agent.id}
                  style={styles.agentChoice}
                  onPress={() => onAssign(order, agent.id)}
                  disabled={assigningOrder === order.id}
                >
                  <Text style={styles.agentText}>{agent.name}</Text>
                  {order.deliveryAgent?.id === agent.id ? (
                    <MaterialIcons name="check-circle" size={18} color={colors.green} />
                  ) : null}
                </Pressable>
              )) : <Text style={styles.helper}>No couriers are available yet.</Text>}
            </View>
          ) : null}
          <OrderChat
            orderId={order.id}
            participantId={participantId}
            participantRole="VENDOR"
            otherParticipantName={order.customerName}
            unreadMessageCount={order.unreadMessageCount}
            whatsappNumber={store.whatsappNumber}
            storeName={store.name}
          />
          {nextStatus[order.status] ? (
            <ActionButton
              title={assigningOrder === order.id
                ? "Updating order..."
                : order.status === "READY" && !order.deliveryAgent
                  ? "Assign a courier before dispatch"
                  : `Mark ${statuses[nextStatus[order.status]!]} →`}
              onPress={() => onStatus(order, nextStatus[order.status]!)}
              disabled={
                assigningOrder === order.id ||
                (order.status === "READY" && !order.deliveryAgent)
              }
            />
          ) : (
            <Text style={styles.orderStatus}>{statuses[order.status]}</Text>
          )}
        </View>
      )) : (
        <View style={styles.empty}>
          <MaterialIcons name="receipt-long" size={25} color={colors.green} />
          <Text style={styles.emptyTitle}>No incoming orders</Text>
          <Text style={styles.helper}>New customer orders will appear here.</Text>
        </View>
      )}
    </ScrollView>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: "schedule" | "receipt-long" | "restaurant-menu" }) {
  return (
    <View style={styles.metric}>
      <MaterialIcons name={icon} size={18} color={colors.green} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const colors = {
  paper: "#faf8f2",
  card: "#fffefa",
  ink: "#253b2e",
  green: "#315b40",
  greenLight: "#e9eee3",
  muted: "#7d8378",
  line: "#e8e5db",
  danger: "#98594d"
};

const styles = StyleSheet.create({
  screen: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 36 },
  loading: { padding: 32 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18, borderRadius: 16, padding: 16, backgroundColor: colors.greenLight },
  flexOne: { flex: 1 },
  eyebrow: { color: colors.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  title: { marginTop: 5, color: colors.ink, fontSize: 29, fontWeight: "700", letterSpacing: -1.2 },
  muted: { marginTop: 5, color: colors.muted, fontSize: 13, lineHeight: 19 },
  statusBadge: { minHeight: 38, justifyContent: "center", borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 },
  openBadge: { backgroundColor: colors.greenLight },
  closedBadge: { backgroundColor: "#f8eae6" },
  statusText: { color: colors.green, fontSize: 10, fontWeight: "800" },
  closedText: { color: colors.danger },
  error: { marginBottom: 10, borderRadius: 9, padding: 12, backgroundColor: "#f8eae6", color: colors.danger, fontSize: 12, lineHeight: 18 },
  successBanner: { marginBottom: 10, borderRadius: 9, padding: 12, backgroundColor: colors.greenLight, color: colors.green, fontSize: 12, lineHeight: 18 },
  metrics: { flexDirection: "row", gap: 9, marginBottom: 10 },
  metric: { flex: 1, minHeight: 98, alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 8, backgroundColor: colors.card },
  metricValue: { color: colors.ink, fontSize: 21, fontWeight: "800" },
  metricLabel: { color: colors.muted, fontSize: 9, textAlign: "center" },
  salesCard: { marginBottom: 20, borderRadius: 14, padding: 16, backgroundColor: colors.greenLight },
  salesAmount: { marginTop: 5, color: colors.green, fontSize: 28, fontWeight: "800" },
  helper: { marginTop: 4, color: colors.muted, fontSize: 11, lineHeight: 16 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 5, marginBottom: 11 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: "700" },
  addButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 23, backgroundColor: colors.green },
  card: { marginBottom: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 15, backgroundColor: colors.card },
  field: { minHeight: 48, marginTop: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.ink, fontSize: 13 },
  compactField: { flex: 1, minWidth: 0 },
  multilineField: { minHeight: 76, paddingTop: 12 },
  button: { minHeight: 46, alignItems: "center", justifyContent: "center", marginTop: 10, borderRadius: 9, paddingHorizontal: 14, backgroundColor: colors.green },
  buttonText: { color: "white", fontSize: 12, fontWeight: "700" },
  secondaryButton: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  secondaryButtonText: { color: colors.green },
  disabledButton: { opacity: 0.55 },
  pressedButton: { opacity: 0.8 },
  fieldLabel: { marginTop: 14, color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  currencyPicker: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 8 },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
  categoryChip: { minHeight: 35, justifyContent: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7 },
  selectedCategory: { borderColor: colors.green, backgroundColor: colors.green },
  categoryText: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  selectedCategoryText: { color: "white" },
  photoPreview: { position: "relative", marginTop: 9 },
  photoPreviewImage: { width: "100%", height: 150, borderRadius: 10, backgroundColor: colors.greenLight },
  removePhotoButton: { position: "absolute", top: 8, right: 8, width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: colors.card },
  suggestionsCard: { marginTop: 11, borderWidth: 1, borderColor: "#e4e9dc", borderRadius: 10, padding: 10, backgroundColor: "#f6f8f2" },
  suggestionChip: { minHeight: 34, justifyContent: "center", borderWidth: 1, borderColor: "#e2e8da", borderRadius: 18, paddingHorizontal: 10, backgroundColor: colors.card },
  suggestionText: { color: colors.green, fontSize: 10, fontWeight: "600" },
  contactCard: { marginBottom: 18, borderWidth: 1, borderColor: "#d6e8d8", borderRadius: 14, padding: 14, backgroundColor: "#f6faf4" },
  contactHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  variantHeading: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  variantRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  variantFields: { flex: 1, flexDirection: "row", gap: 7 },
  addVariantButton: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 20, paddingHorizontal: 11, backgroundColor: colors.green },
  addVariantText: { color: "white", fontSize: 10, fontWeight: "700" },
  removeVariantButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", marginTop: 8, borderWidth: 1, borderColor: "#f0d7d2", borderRadius: 20, backgroundColor: "#fff8f6" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 10, backgroundColor: colors.card },
  menuImage: { width: 60, height: 60, borderRadius: 10, backgroundColor: colors.greenLight },
  menuItemName: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  menuPrice: { color: colors.green, fontSize: 11, fontWeight: "800" },
  variantBadges: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  variantBadge: { overflow: "hidden", borderRadius: 12, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: colors.greenLight, color: colors.green, fontSize: 9, fontWeight: "600" },
  empty: { alignItems: "center", justifyContent: "center", marginBottom: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 22, backgroundColor: colors.card },
  emptyTitle: { marginTop: 8, color: colors.ink, fontSize: 13, fontWeight: "700" },
  ordersHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16, marginBottom: 10 },
  orderCard: { gap: 10, marginBottom: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, backgroundColor: colors.card },
  orderHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  orderId: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  orderStatus: { alignSelf: "flex-start", borderRadius: 16, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: colors.greenLight, color: colors.green, fontSize: 9, fontWeight: "700" },
  orderItems: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 9 },
  orderItem: { marginBottom: 4, color: colors.muted, fontSize: 11 },
  orderTotal: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  assignment: { gap: 7, borderTopWidth: 1, borderColor: colors.line, paddingTop: 9 },
  agentChoice: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 11 },
  agentText: { color: colors.ink, fontSize: 12 }
});
