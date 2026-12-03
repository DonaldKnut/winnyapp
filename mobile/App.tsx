import { CameraView, useCameraPermissions } from "expo-camera";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { MaterialIcons } from "@react-native-vector-icons/material-icons";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from "react";
import {
  Alert,
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions
} from "react-native";
import { API_ORIGIN, apiRequest, ApiError, setSessionToken } from "./src/api";
import { formatMoney } from "./src/currency";
import OrderChat from "./src/order-chat";
import type {
  Account,
  CustomerReview,
  NutritionResult,
  Order,
  OrderStatus,
  Product,
  ProductVariant,
  Store
} from "./src/types";
import VendorDashboard from "./src/vendor-dashboard";

type Tab = "home" | "cart" | "scan" | "account" | "vendor" | "delivery";
type MaterialIconName = ComponentProps<typeof MaterialIcons>["name"];
type CartLine = {
  id: string;
  productId: string;
  storeId: string;
  currency: string;
  variantId?: string;
  variantName?: string;
  name: string;
  storeName: string;
  price: number;
  quantity: number;
};
type NativeSession = { user: Account; token: string };
type ProductListing = { product: Product; store: Store };

const colors = {
  paper: "#faf8f2",
  card: "#fffefa",
  ink: "#253b2e",
  green: "#315b40",
  greenLight: "#e9eee3",
  muted: "#7d8378",
  line: "#e8e5db",
  orange: "#d98a58",
  danger: "#98594d"
};
const categories = ["All", "Bowls", "Burgers", "Pizza", "Salads", "Desserts", "Drinks", "Sides"];
const statuses: Record<OrderStatus, string> = {
  PENDING: "Awaiting confirmation",
  CONFIRMED: "Confirmed",
  PREPARING: "Being prepared",
  READY: "Ready for delivery",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};
const orderSteps: OrderStatus[] = ["CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED"];
const sessionKey = "savor-native-session";

function imageUri(path: string) {
  return path.startsWith("http") ? path : `${API_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
}

function Field({
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "numeric";
  multiline?: boolean;
}) {
  return (
    <TextInput
      style={[styles.field, multiline && styles.multilineField]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#a1a398"
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType}
      autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
    />
  );
}

function Button({
  title,
  onPress,
  secondary = false,
  disabled = false
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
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

function ScreenTitle({ eyebrow, title, detail }: { eyebrow: string; title: string; detail?: string }) {
  return (
    <View style={styles.screenTitle}>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.screenHeading}>{title}</Text>
      {detail ? <Text style={styles.mutedText}>{detail}</Text> : null}
    </View>
  );
}

const carouselSlides: Array<{
  eyebrow: string;
  title: string;
  body: string;
  icon: MaterialIconName;
  action: "nearby" | "scan" | "orders";
  actionLabel: string;
  background: string;
}> = [
  {
    eyebrow: "GOOD FOOD, MADE CLOSE",
    title: "Meet your\nneighborhood kitchens.",
    body: "Find open local kitchens, with the closest options first when you share your location.",
    icon: "near-me",
    action: "nearby",
    actionLabel: "Find kitchens near me",
    background: "#e9eee3"
  },
  {
    eyebrow: "A MENU THAT FITS YOU",
    title: "Find a new\nfavorite flavor.",
    body: "Explore local dishes, choose the size or portion that suits you, and share your experience with a review.",
    icon: "restaurant",
    action: "scan",
    actionLabel: "Explore food scan",
    background: "#f6e8d9"
  },
  {
    eyebrow: "YOUR ORDER, YOUR WAY",
    title: "Every update,\nall in one place.",
    body: "Chat with the kitchen, follow delivery progress, and cancel eligible orders before they head out.",
    icon: "forum",
    action: "orders",
    actionLabel: "View my account",
    background: "#e8edf0"
  }
];

function HomeCarousel({
  pageWidth,
  openNearby,
  openScanner,
  openOrders,
  storeCount,
  nearbyEnabled,
  nearbyLoading
}: {
  pageWidth: number;
  openNearby: () => void;
  openScanner: () => void;
  openOrders: () => void;
  storeCount: number;
  nearbyEnabled: boolean;
  nearbyLoading: boolean;
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scrollX = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    const timer = setInterval(() => {
      const nextSlide = (activeSlide + 1) % carouselSlides.length;
      scrollRef.current?.scrollTo({ x: nextSlide * pageWidth, animated: true });
      setActiveSlide(nextSlide);
    }, 5200);
    return () => clearInterval(timer);
  }, [activeSlide, pageWidth]);

  function activate(action: typeof carouselSlides[number]["action"]) {
    if (action === "nearby") openNearby();
    else if (action === "scan") openScanner();
    else openOrders();
  }

  return (
    <View style={styles.carousel}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: true }
        )}
        onMomentumScrollEnd={({ nativeEvent }) => {
          setActiveSlide(Math.round(nativeEvent.contentOffset.x / pageWidth));
        }}
      >
        {carouselSlides.map((slide, index) => {
          const inputRange = [(index - 1) * pageWidth, index * pageWidth, (index + 1) * pageWidth];
          const scale = scrollX.interpolate({
            inputRange,
            outputRange: [0.96, 1, 0.96],
            extrapolate: "clamp"
          });
          const opacity = scrollX.interpolate({
            inputRange,
            outputRange: [0.72, 1, 0.72],
            extrapolate: "clamp"
          });
          const body = index === 0 && nearbyEnabled
            ? `${storeCount} open ${storeCount === 1 ? "kitchen is" : "kitchens are"} listed, closest first.`
            : slide.body;
          const actionLabel = slide.action === "nearby" && nearbyLoading
            ? "Finding nearby kitchens..."
            : slide.action === "nearby" && nearbyEnabled
              ? "Refresh nearby kitchens"
              : slide.actionLabel;

          return (
            <Animated.View
              key={slide.eyebrow}
              style={[styles.carouselSlide, { width: pageWidth, opacity, transform: [{ scale }] }]}
            >
              <View style={[styles.carouselCard, { backgroundColor: slide.background }]}>
                <View style={styles.carouselIcon}>
                  <MaterialIcons name={slide.icon} size={24} color={colors.green} />
                </View>
                <Text style={styles.carouselEyebrow}>{slide.eyebrow}</Text>
                <Text style={styles.carouselTitle}>{slide.title}</Text>
                <Text style={styles.carouselBody}>{body}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => activate(slide.action)}
                  disabled={slide.action === "nearby" && nearbyLoading}
                  style={styles.carouselAction}
                >
                  <Text style={styles.carouselActionText}>{actionLabel}</Text>
                  {slide.action === "nearby" && nearbyLoading
                    ? <ActivityIndicator size="small" color="white" />
                    : <MaterialIcons name="arrow-forward" size={17} color="white" />}
                </Pressable>
                <MaterialIcons name={slide.icon} size={104} color="#315b4014" style={styles.carouselDecoration} />
              </View>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
      <View style={styles.carouselDots}>
        {carouselSlides.map((slide, index) => (
          <Pressable
            key={slide.eyebrow}
            accessibilityRole="button"
            accessibilityLabel={`Show slide ${index + 1} of ${carouselSlides.length}`}
            onPress={() => {
              scrollRef.current?.scrollTo({ x: index * pageWidth, animated: true });
              setActiveSlide(index);
            }}
            style={[styles.carouselDot, index === activeSlide && styles.carouselDotActive]}
          />
        ))}
      </View>
    </View>
  );
}

export default function App() {
  const { width: windowWidth } = useWindowDimensions();
  const [account, setAccount] = useState<Account | null>(null);
  const [booting, setBooting] = useState(true);
  const [stores, setStores] = useState<Store[]>([]);
  const [storesLoading, setStoresLoading] = useState(true);
  const [nearbyEnabled, setNearbyEnabled] = useState(false);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("home");
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [customerName, setCustomerName] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [barcode, setBarcode] = useState("");
  const [nutrition, setNutrition] = useState<NutritionResult | null>(null);
  const [photoUri, setPhotoUri] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoCameraOpen, setPhotoCameraOpen] = useState(false);
  const [photoCameraReady, setPhotoCameraReady] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const photoCameraRef = useRef<CameraView>(null);
  const barcodeScanned = useRef(false);
  const [vendorOrders, setVendorOrders] = useState<Order[]>([]);
  const [deliveryAgents, setDeliveryAgents] = useState<Array<{ id: string; name: string }>>([]);
  const [assigningOrder, setAssigningOrder] = useState("");
  const [activeDeliveryOrders, setActiveDeliveryOrders] = useState<Order[]>([]);
  const [sharingLocation, setSharingLocation] = useState(false);
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const locationBusy = useRef(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const nearbyCoordinates = useRef<{ latitude: number; longitude: number } | null>(null);

  const loadStores = useCallback(async () => {
    try {
      const coordinates = nearbyCoordinates.current;
      const query = coordinates
        ? `?latitude=${coordinates.latitude}&longitude=${coordinates.longitude}`
        : "";
      setStores(await apiRequest<Store[]>(`/stores${query}`));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load nearby kitchens.");
    } finally {
      setStoresLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    if (account?.role !== "CUSTOMER") return;
    setOrdersLoading(true);
    try {
      setOrders(await apiRequest<Order[]>("/orders/customer"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load your orders.");
    } finally {
      setOrdersLoading(false);
    }
  }, [account?.role]);

  const loadVendorData = useCallback(async () => {
    if (account?.role !== "VENDOR") return;
    try {
      await apiRequest<Store>("/stores/me");
      const [nextOrders, agents] = await Promise.all([
        apiRequest<Order[]>("/orders/vendor"),
        apiRequest<Array<{ id: string; name: string }>>("/orders/vendor/delivery-agents")
      ]);
      setVendorOrders(nextOrders);
      setDeliveryAgents(agents);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setVendorOrders([]);
        setDeliveryAgents([]);
        setError("");
        return;
      }
      setError(cause instanceof Error ? cause.message : "Could not load the kitchen dashboard.");
    }
  }, [account?.role]);

  const loadDeliveryData = useCallback(async () => {
    if (account?.role !== "DELIVERY_AGENT") return;
    try {
      setActiveDeliveryOrders(await apiRequest<Order[]>("/orders/delivery-agent"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load assigned deliveries.");
    }
  }, [account?.role]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const token = await SecureStore.getItemAsync(sessionKey);
        if (!token) return;
        setSessionToken(token);
        const { user } = await apiRequest<{ user: Account }>("/auth/me");
        if (active) {
          setAccount(user);
          setCustomerName(user.name);
        }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) {
          await SecureStore.deleteItemAsync(sessionKey);
          setSessionToken(null);
        } else if (active) {
          setError(cause instanceof Error ? cause.message : "Could not restore your session.");
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    void restoreSession();
    void loadStores();
    return () => { active = false; };
  }, [loadStores]);

  useEffect(() => {
    if (account?.role === "CUSTOMER") {
      void loadOrders();
      const interval = setInterval(() => { void loadOrders(); }, 15_000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [account?.role, loadOrders]);

  useEffect(() => {
    if (account?.role === "VENDOR") {
      void loadVendorData();
      const interval = setInterval(() => { void loadVendorData(); }, 15_000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [account?.role, loadVendorData]);

  useEffect(() => {
    if (account?.role === "DELIVERY_AGENT") {
      void loadDeliveryData();
      const interval = setInterval(() => { void loadDeliveryData(); }, 15_000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [account?.role, loadDeliveryData]);

  useEffect(() => () => {
    locationSubscription.current?.remove();
  }, []);

  const listings = useMemo(() => stores.flatMap((store) =>
    store.products.map((product) => ({ product, store }))
  ), [stores]);
  const filteredListings = useMemo(() => listings.filter(({ product, store }) =>
    (category === "All" || product.category === category) &&
    `${product.name} ${product.description} ${store.name}`.toLowerCase().includes(search.toLowerCase())
  ), [category, listings, search]);
  const cartItems = Object.values(cart);
  const cartCount = cartItems.reduce((sum, line) => sum + line.quantity, 0);
  const currencyTotals = [...cartItems.reduce((totals, line) => {
    const current = totals.get(line.currency) ?? { subtotal: 0, stores: new Set<string>() };
    current.subtotal += line.price * line.quantity;
    current.stores.add(line.storeId);
    totals.set(line.currency, current);
    return totals;
  }, new Map<string, { subtotal: number; stores: Set<string> }>())].map(([currency, total]) => ({
    currency,
    subtotal: total.subtotal,
    deliveryFee: total.stores.size * 3.5,
    total: total.subtotal + total.stores.size * 3.5
  }));
  const tabs: Array<{ key: Tab; title: string; icon: MaterialIconName }> = [
    { key: "home", title: "Explore", icon: "home" },
    { key: "cart", title: `Bag${cartCount ? ` ${cartCount}` : ""}`, icon: "shopping-bag" },
    { key: "scan", title: "Food scan", icon: "qr-code-scanner" },
    { key: "account", title: "Account", icon: "person" },
    ...(account?.role === "VENDOR" ? [{ key: "vendor" as const, title: "Dashboard", icon: "storefront" as const }] : []),
    ...(account?.role === "DELIVERY_AGENT" ? [{ key: "delivery" as const, title: "Deliveries", icon: "local-shipping" as const }] : [])
  ];

  function addToCart(listing: ProductListing) {
    const { product, store } = listing;
    const variantId = selectedVariants[product.id] ?? product.variants[0]?.id;
    const variant = product.variants.find((item) => item.id === variantId);
    const id = `${product.id}:${variant?.id ?? "base"}`;
    setCart((current) => ({
      ...current,
      [id]: {
        id,
        productId: product.id,
        storeId: store.id,
        ...(variant ? { variantId: variant.id, variantName: variant.name } : {}),
        name: product.name,
        storeName: store.name,
        currency: store.currency,
        price: variant?.price ?? product.price,
        quantity: (current[id]?.quantity ?? 0) + 1
      }
    }));
    setNotice(`${product.name}${variant ? ` · ${variant.name}` : ""} added to your bag.`);
    setTimeout(() => setNotice(""), 2200);
  }

  function changeQuantity(id: string, delta: number) {
    setCart((current) => {
      const line = current[id];
      if (!line) return current;
      const quantity = line.quantity + delta;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[id];
        return next;
      }
      return { ...current, [id]: { ...line, quantity } };
    });
  }

  async function acceptSession(session: NativeSession) {
    await SecureStore.setItemAsync(sessionKey, session.token);
    setSessionToken(session.token);
    setAccount(session.user);
    setCustomerName(session.user.name);
    setPassword("");
    setAuthMode("login");
    setError("");
    setNotice(`Welcome to Savor, ${session.user.name.split(" ")[0]}.`);
    setTimeout(() => setNotice(""), 2500);
  }

  async function submitAuth() {
    setLoadingAction(true);
    setError("");
    setNotice("");
    try {
      if (authMode === "register") {
        await apiRequest<{ message: string }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password })
        });
      }
      const session = await apiRequest<NativeSession>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password })
      });
      await acceptSession(session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete this account action.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function signOut() {
    locationSubscription.current?.remove();
    locationSubscription.current = null;
    setSharingLocation(false);
    await SecureStore.deleteItemAsync(sessionKey);
    setSessionToken(null);
    setAccount(null);
    setOrders([]);
    setVendorOrders([]);
    setActiveDeliveryOrders([]);
    setTab("home");
    setNotice("You have been signed out.");
  }

  async function becomeDeliveryAgent() {
    setLoadingAction(true);
    try {
      const session = await apiRequest<NativeSession>("/auth/become-delivery-agent", { method: "POST" });
      await acceptSession(session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not activate delivery access.");
    } finally {
      setLoadingAction(false);
    }
  }

  function openVendorSetup() {
    if (account?.role === "VENDOR") {
      setTab("vendor");
      return;
    }
    if (!account) {
      setTab("account");
      setNotice("Sign in or create a customer account, then continue here to open your store.");
      return;
    }
    if (account.role !== "CUSTOMER") {
      setTab("account");
      setError("Vendor access can be activated from a customer account.");
      return;
    }

    Alert.alert(
      "Open a store on Savor?",
      "We’ll convert your customer account to a vendor account, then open the form to create your store.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Continue",
          onPress: () => {
            void (async () => {
              setLoadingAction(true);
              setError("");
              try {
                const session = await apiRequest<NativeSession>("/auth/become-vendor", { method: "POST" });
                await acceptSession(session);
                setTab("vendor");
                setNotice("Vendor access is ready. Create your store to get started.");
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : "Could not activate vendor access.");
              } finally {
                setLoadingAction(false);
              }
            })();
          }
        }
      ]
    );
  }

  async function placeOrder() {
    if (account?.role !== "CUSTOMER") {
      setError("Sign in with a customer account before placing an order.");
      setTab("account");
      return;
    }
    if (!cartItems.length || !customerName.trim() || deliveryAddress.trim().length < 5) {
      setError("Add your name and a complete delivery address before checkout.");
      return;
    }
    setLoadingAction(true);
    setError("");
    try {
      const created = await apiRequest<Order[]>("/orders", {
        method: "POST",
        body: JSON.stringify({
          demoPaymentConfirmed: true,
          customerName: customerName.trim(),
          deliveryAddress: deliveryAddress.trim(),
          items: cartItems.map(({ productId, variantId, quantity }) => ({
            productId,
            ...(variantId ? { variantId } : {}),
            quantity
          }))
        })
      });
      setCart({});
      setOrders((current) => [...created, ...current]);
      setTab("account");
      setNotice(`${created.length === 1 ? "Your order is" : `${created.length} orders are`} on the way to the kitchen.`);
      setTimeout(() => setNotice(""), 3500);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not place your order.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function confirmReceived(order: Order) {
    setLoadingAction(true);
    try {
      await apiRequest(`/orders/${encodeURIComponent(order.id)}/confirm-delivery`, { method: "POST" });
      await loadOrders();
      setNotice("Thanks! The kitchen has been notified that your order arrived.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm receipt.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function submitReview(order: Order, rating: number, comment: string) {
    try {
      const review = await apiRequest<CustomerReview>(`/orders/${encodeURIComponent(order.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ rating, comment: comment.trim() })
      });
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, review } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your review.");
      throw cause;
    }
  }

  async function cancelOrder(order: Order) {
    setCancellingOrder(order.id);
    setError("");
    try {
      await apiRequest<void>(`/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: "POST"
      });
      await loadOrders();
      setNotice("Your order has been cancelled.");
      setTimeout(() => setNotice(""), 3000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this order.");
    } finally {
      setCancellingOrder("");
    }
  }

  async function findNearbyStores() {
    setNearbyLoading(true);
    setError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setError("Allow location access to find open kitchens near you.");
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      nearbyCoordinates.current = { latitude: coords.latitude, longitude: coords.longitude };
      setNearbyEnabled(true);
      await loadStores();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not find kitchens near you.");
    } finally {
      setNearbyLoading(false);
    }
  }

  async function analyzeBarcode(code = barcode) {
    if (!code.trim()) {
      setError("Enter a product barcode first.");
      return;
    }
    setLoadingAction(true);
    setError("");
    setNutrition(null);
    try {
      setNutrition(await apiRequest<NutritionResult>(`/nutrition/barcode/${encodeURIComponent(code.trim())}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not look up this barcode.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function analyzeFoodPhoto(uri: string, fileName: string) {
    setPhotoUri(uri);
    setLoadingAction(true);
    setError("");
    setNutrition(null);
    try {
      const photoFile = new File(uri);
      if (!photoFile.exists || !photoFile.size) {
        throw new Error("Could not read the selected photo. Choose it again or take a new photo.");
      }
      const form = new FormData();
      form.append("photo", photoFile, fileName);
      setNutrition(await apiRequest<NutritionResult>("/nutrition/photo", {
        method: "POST",
        body: form
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not analyze this food photo.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function chooseMealPhoto() {
    let asset: ImagePicker.ImagePickerAsset;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Allow photo-library access to analyze a meal picture.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.8
      });
      if (result.canceled || !result.assets[0]) return;
      asset = result.assets[0];
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open your photo library.");
      return;
    }
    await analyzeFoodPhoto(asset.uri, asset.fileName ?? "food-photo.jpg");
  }

  async function captureFoodPhoto() {
    if (!photoCameraReady || !photoCameraRef.current) {
      setError("The camera is still starting. Please try again in a moment.");
      return;
    }
    try {
      const picture = await photoCameraRef.current.takePictureAsync({ quality: 0.8 });
      setPhotoCameraOpen(false);
      setPhotoCameraReady(false);
      await analyzeFoodPhoto(picture.uri, "food-photo.jpg");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not capture a food photo.");
    }
  }

  async function toggleFoodCamera() {
    if (photoCameraOpen) {
      setPhotoCameraOpen(false);
      setPhotoCameraReady(false);
      return;
    }
    try {
      let permissionGranted = cameraPermission?.granted ?? false;
      if (!permissionGranted) {
        const permission = await requestCameraPermission();
        permissionGranted = permission.granted;
      }
      if (!permissionGranted) {
        setError("Allow camera access to take a food photo.");
        return;
      }
      setCameraOpen(false);
      setPhotoCameraReady(false);
      setPhotoCameraOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request camera access.");
    }
  }

  async function setOrderStatus(order: Order, status: OrderStatus) {
    setAssigningOrder(order.id);
    setError("");
    try {
      await apiRequest(`/orders/vendor/${encodeURIComponent(order.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      await loadVendorData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this order.");
    } finally {
      setAssigningOrder("");
    }
  }

  async function assignAgent(order: Order, agentId: string | null) {
    setAssigningOrder(order.id);
    setError("");
    try {
      await apiRequest(`/orders/vendor/${encodeURIComponent(order.id)}/delivery-agent`, {
        method: "PATCH",
        body: JSON.stringify({ agentId })
      });
      await loadVendorData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not assign this courier.");
    } finally {
      setAssigningOrder("");
    }
  }

  async function toggleLocationSharing() {
    if (sharingLocation) {
      locationSubscription.current?.remove();
      locationSubscription.current = null;
      setSharingLocation(false);
      setNotice("Location sharing stopped.");
      return;
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      setError("Allow location access to share your route with customers.");
      return;
    }
    const hasActiveDelivery = activeDeliveryOrders.some((order) => order.status === "OUT_FOR_DELIVERY");
    if (!hasActiveDelivery) {
      setError("You can share your route after an assigned order is out for delivery.");
      return;
    }
    try {
      locationSubscription.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 10_000, distanceInterval: 20 },
        async ({ coords }) => {
          if (locationBusy.current) return;
          locationBusy.current = true;
          try {
            await apiRequest("/orders/delivery-agent/location", {
              method: "PATCH",
              body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude })
            });
            setError("");
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not share your location.");
          } finally {
            locationBusy.current = false;
          }
        }
      );
      setSharingLocation(true);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start location sharing.");
    }
  }

  async function toggleCamera() {
    if (cameraPermission?.granted) {
      barcodeScanned.current = false;
      setCameraOpen((open) => !open);
      return;
    }
    try {
      const permission = await requestCameraPermission();
      if (permission.granted) {
        barcodeScanned.current = false;
        setCameraOpen(true);
      } else {
        setError("Allow camera access to scan a food barcode.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request camera access.");
    }
  }

  if (booting) {
    return (
      <View style={styles.bootScreen}>
        <Text style={styles.brand}>savor<Text style={styles.brandDot}>.</Text></Text>
        <ActivityIndicator color={colors.green} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>savor<Text style={styles.brandDot}>.</Text></Text>
          <Text style={styles.topBarCaption}>GOOD FOOD, GOOD MOOD</Text>
        </View>
        <Pressable style={styles.topBag} onPress={() => setTab("cart")} accessibilityLabel={`Bag, ${cartCount} items`}>
          <MaterialIcons name="shopping-bag" size={22} color={colors.green} />
          {cartCount > 0 ? <Text style={styles.bagBadge}>{cartCount}</Text> : null}
        </Pressable>
      </View>

      {error ? (
        <Pressable style={styles.errorBanner} onPress={() => setError("")}>
          <Text style={styles.errorText}>{error}  ×</Text>
        </Pressable>
      ) : null}
      {notice ? <Text style={styles.noticeBanner}>{notice}</Text> : null}

      {tab === "home" && (
        <FlatList
          key="marketplace"
          data={filteredListings}
          numColumns={2}
          keyExtractor={({ product, store }) => `${store.id}-${product.id}`}
          columnWrapperStyle={styles.productRow}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadStores(); }} tintColor={colors.green} />}
          ListHeaderComponent={
            <View>
              <HomeCarousel
                pageWidth={Math.min(windowWidth - 32, 500)}
                openNearby={() => void findNearbyStores()}
                openScanner={() => setTab("scan")}
                openOrders={() => setTab("account")}
                storeCount={stores.length}
                nearbyEnabled={nearbyEnabled}
                nearbyLoading={nearbyLoading}
              />
              <View style={styles.nearbyPanel}>
                <View style={styles.nearbyCopy}>
                  <Text style={styles.nearbyCount}>{stores.length} open {stores.length === 1 ? "kitchen" : "kitchens"}</Text>
                  <Text style={styles.helperText}>
                    {nearbyEnabled ? "Closest kitchens are shown first." : "Discover kitchens serving your area."}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Find open kitchens near me"
                  style={styles.nearbyButton}
                  onPress={() => void findNearbyStores()}
                  disabled={nearbyLoading}
                >
                  {nearbyLoading
                    ? <ActivityIndicator size="small" color={colors.green} />
                    : <MaterialIcons name="near-me" size={20} color={colors.green} />}
                </Pressable>
              </View>
              <View style={styles.vendorInvite}>
                <View style={styles.vendorInviteIcon}>
                  <MaterialIcons name="storefront" size={23} color={colors.green} />
                </View>
                <Text style={styles.vendorInviteEyebrow}>THE SAVOUR SIDE OF SELLING</Text>
                <Text style={styles.vendorInviteTitle}>
                  {account?.role === "VENDOR" ? "Your kitchen, your corner." : "Have a kitchen to share?"}
                </Text>
                <Text style={styles.vendorInviteBody}>
                  {account?.role === "VENDOR"
                    ? "Manage your store, menu, and incoming orders from your dashboard."
                    : "Open your store on Savor, add your menu, and share your dishes with the neighborhood."}
                </Text>
                <Button
                  title={
                    loadingAction && account?.role === "CUSTOMER"
                      ? "Setting up vendor access..."
                      : account?.role === "VENDOR"
                        ? "Open your vendor dashboard  →"
                        : account?.role === "DELIVERY_AGENT"
                          ? "Use a customer account to start"
                          : account
                            ? "Continue as a vendor  →"
                            : "Sign in to open a store  →"
                  }
                  onPress={openVendorSetup}
                  disabled={loadingAction}
                />
              </View>
              <View style={styles.menuHeading}>
                <View><Text style={styles.eyebrow}>FRESH FROM YOUR NEIGHBORHOOD</Text><Text style={styles.sectionHeading}>Find your <Text style={styles.italic}>next favorite.</Text></Text></View>
              </View>
              <TextInput
                style={styles.search}
                value={search}
                onChangeText={setSearch}
                placeholder="Search dishes or kitchens"
                placeholderTextColor="#96998f"
                returnKeyType="search"
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
                {categories.map((item) => (
                  <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryChip, item === category && styles.categoryChipSelected]}>
                    <Text style={[styles.categoryText, item === category && styles.categoryTextSelected]}>{item}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {storesLoading && !stores.length ? <ActivityIndicator style={styles.loadingSpace} color={colors.green} /> : null}
              {!storesLoading && !listings.length ? (
                <View style={styles.emptyPanel}>
                  <Text style={styles.emptyEmoji}>🥡</Text>
                  <Text style={styles.cardTitle}>Local kitchens are getting ready</Text>
                  <Text style={styles.mutedText}>Refresh in a moment to see new menus.</Text>
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={!storesLoading && listings.length ? <Text style={styles.noResults}>No dishes match this search yet.</Text> : undefined}
          renderItem={({ item }) => {
            const selectedId = selectedVariants[item.product.id] ?? item.product.variants[0]?.id;
            const selected = item.product.variants.find((variant) => variant.id === selectedId);
            return (
              <ProductCard
                item={item}
                selected={selected}
                onSelect={(variant: ProductVariant) => setSelectedVariants((current) => ({ ...current, [item.product.id]: variant.id }))}
                onAdd={() => addToCart(item)}
              />
            );
          }}
        />
      )}

      {tab === "cart" && (
        <CartScreen
          cartItems={cartItems}
          currencyTotals={currencyTotals}
          customerName={customerName}
          deliveryAddress={deliveryAddress}
          account={account}
          loadingAction={loadingAction}
          onName={setCustomerName}
          onAddress={setDeliveryAddress}
          onQuantity={changeQuantity}
          onCheckout={() => void placeOrder()}
          onSignIn={() => setTab("account")}
        />
      )}

      {tab === "scan" && (
        <ScanScreen
          barcode={barcode}
          setBarcode={setBarcode}
          photoUri={photoUri}
          nutrition={nutrition}
          loadingAction={loadingAction}
          cameraOpen={cameraOpen}
          photoCameraOpen={photoCameraOpen}
          photoCameraRef={photoCameraRef}
          photoCameraReady={photoCameraReady}
          cameraPermission={cameraPermission?.granted ?? false}
          onPickPhoto={() => void chooseMealPhoto()}
          onTogglePhotoCamera={() => void toggleFoodCamera()}
          onPhotoCameraReady={() => setPhotoCameraReady(true)}
          onCaptureFoodPhoto={() => void captureFoodPhoto()}
          onBarcode={() => void analyzeBarcode()}
          onAnalyzeScanned={(code) => {
            if (barcodeScanned.current) return;
            barcodeScanned.current = true;
            setBarcode(code);
            setCameraOpen(false);
            void analyzeBarcode(code);
          }}
          onToggleCamera={() => void toggleCamera()}
        />
      )}

      {tab === "account" && (
        <AccountScreen
          account={account}
          orders={orders}
          ordersLoading={ordersLoading}
          name={name}
          email={email}
          password={password}
          authMode={authMode}
          loadingAction={loadingAction}
          onName={setName}
          onEmail={setEmail}
          onPassword={setPassword}
          onAuthMode={setAuthMode}
          onSubmit={() => void submitAuth()}
          onSignOut={() => void signOut()}
          onBecomeAgent={() => void becomeDeliveryAgent()}
          onConfirmReceived={(order) => void confirmReceived(order)}
          onSubmitReview={submitReview}
          onCancelOrder={cancelOrder}
          cancellingOrder={cancellingOrder}
        />
      )}

      {tab === "vendor" && account?.role === "VENDOR" && (
        <VendorDashboard
          participantId={account.id}
          orders={vendorOrders}
          agents={deliveryAgents}
          assigningOrder={assigningOrder}
          onReload={() => void loadVendorData()}
          onStatus={(order, status) => void setOrderStatus(order, status)}
          onAssign={(order, agentId) => void assignAgent(order, agentId)}
          onStoreUpdated={() => void loadStores()}
        />
      )}

      {tab === "delivery" && account?.role === "DELIVERY_AGENT" && (
        <DeliveryScreen
          orders={activeDeliveryOrders}
          sharingLocation={sharingLocation}
          onReload={() => void loadDeliveryData()}
          onToggleLocation={() => void toggleLocationSharing()}
        />
      )}

      <View style={styles.tabBar}>
        {tabs.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => { setTab(item.key); setError(""); }}
            style={styles.tabItem}
          >
            <MaterialIcons name={item.icon} size={21} color={tab === item.key ? colors.green : "#92958b"} />
            <Text style={[styles.tabLabel, tab === item.key && styles.tabActive]}>{item.title}</Text>
          </Pressable>
        ))}
      </View>
    </KeyboardAvoidingView>
  );
}

function ProductCard({
  item,
  selected,
  onSelect,
  onAdd
}: {
  item: ProductListing;
  selected?: ProductVariant;
  onSelect: (variant: ProductVariant) => void;
  onAdd: () => void;
}) {
  const price = selected?.price ?? item.product.price;
  return (
    <View style={styles.productCard}>
      <Image source={{ uri: imageUri(item.product.image) }} style={styles.productImage} />
      <View style={styles.productBody}>
        <Text style={styles.productStore} numberOfLines={1}>
          {item.store.name}{item.store.distanceMiles != null ? ` · ${item.store.distanceMiles.toFixed(1)} mi` : ""}
        </Text>
        <Text style={styles.productName} numberOfLines={2}>{item.product.name}</Text>
        <Text style={styles.productDescription} numberOfLines={2}>{item.product.description}</Text>
        {item.product.variants.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.variantList}>
            {item.product.variants.map((variant) => (
              <Pressable
                key={variant.id}
                onPress={() => onSelect(variant)}
                style={[styles.variantChip, selected?.id === variant.id && styles.variantChipSelected]}
              >
                <Text style={[styles.variantText, selected?.id === variant.id && styles.variantTextSelected]}>{variant.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.productFooter}>
          <Text style={styles.productPrice}>{formatMoney(price, item.store.currency)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Add ${item.product.name} to bag`} style={styles.addButton} onPress={onAdd}>
            <MaterialIcons name="add" size={19} color="white" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function CartScreen({
  cartItems,
  currencyTotals,
  customerName,
  deliveryAddress,
  account,
  loadingAction,
  onName,
  onAddress,
  onQuantity,
  onCheckout,
  onSignIn
}: {
  cartItems: CartLine[];
  currencyTotals: Array<{ currency: string; subtotal: number; deliveryFee: number; total: number }>;
  customerName: string;
  deliveryAddress: string;
  account: Account | null;
  loadingAction: boolean;
  onName: (value: string) => void;
  onAddress: (value: string) => void;
  onQuantity: (id: string, delta: number) => void;
  onCheckout: () => void;
  onSignIn: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <ScreenTitle eyebrow="SOMETHING GOOD, IN A BAG" title="Your bag." detail="A little something delicious is on its way." />
      {!cartItems.length ? (
        <View style={styles.emptyPanel}><Text style={styles.emptyEmoji}>🥡</Text><Text style={styles.cardTitle}>Your bag is looking hungry.</Text><Text style={styles.mutedText}>Explore the menu to find your next favorite.</Text></View>
      ) : (
        <>
          {cartItems.map((line) => (
            <View style={styles.cartLine} key={line.id}>
              <View style={styles.cartLineCopy}>
                <Text style={styles.cartStore}>{line.storeName}</Text>
                <Text style={styles.cartName}>{line.name}{line.variantName ? ` · ${line.variantName}` : ""}</Text>
                <Text style={styles.cartPrice}>{formatMoney(line.price, line.currency)}</Text>
              </View>
              <View style={styles.quantityControl}>
                <Pressable onPress={() => onQuantity(line.id, -1)} style={styles.quantityButton}><Text style={styles.quantityText}>−</Text></Pressable>
                <Text style={styles.quantityText}>{line.quantity}</Text>
                <Pressable onPress={() => onQuantity(line.id, 1)} style={styles.quantityButton}><Text style={styles.quantityText}>＋</Text></Pressable>
              </View>
            </View>
          ))}
          <View style={styles.summaryCard}>
            {currencyTotals.map((total) => (
              <View key={total.currency} style={styles.currencySummaryGroup}>
                <SummaryLine label={currencyTotals.length > 1 ? `${total.currency} subtotal` : "Subtotal"} value={formatMoney(total.subtotal, total.currency)} />
                <SummaryLine label="Delivery" value={formatMoney(total.deliveryFee, total.currency)} />
                <SummaryLine label={`Total · ${total.currency}`} value={formatMoney(total.total, total.currency)} bold />
              </View>
            ))}
            <View style={styles.summaryDivider} />
          </View>
          {account?.role === "CUSTOMER" ? (
            <View style={styles.checkoutCard}>
              <Text style={styles.cardTitle}>Delivery details</Text>
              <Field value={customerName} onChangeText={onName} placeholder="Your name" />
              <Field value={deliveryAddress} onChangeText={onAddress} placeholder="Delivery address" multiline />
              <Text style={styles.helperText}>Demo checkout only. No card details are collected or charged.</Text>
              <Button title={loadingAction ? "Sending to the kitchen..." : "Place demo order  →"} onPress={onCheckout} disabled={loadingAction} />
            </View>
          ) : (
            <View style={styles.checkoutCard}>
              <Text style={styles.cardTitle}>{account ? "Customer account required" : "Almost ready for checkout"}</Text>
              <Text style={styles.mutedText}>Sign in with a customer account to place your order.</Text>
              <Button title="Sign in to order  →" onPress={onSignIn} />
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

function SummaryLine({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return <View style={styles.summaryLine}><Text style={[styles.summaryLabel, bold && styles.summaryBold]}>{label}</Text><Text style={[styles.summaryValue, bold && styles.summaryBold]}>{value}</Text></View>;
}

function ScanScreen({
  barcode,
  setBarcode,
  photoUri,
  nutrition,
  loadingAction,
  cameraOpen,
  photoCameraOpen,
  photoCameraRef,
  photoCameraReady,
  cameraPermission,
  onPickPhoto,
  onTogglePhotoCamera,
  onPhotoCameraReady,
  onCaptureFoodPhoto,
  onBarcode,
  onAnalyzeScanned,
  onToggleCamera
}: {
  barcode: string;
  setBarcode: (value: string) => void;
  photoUri: string;
  nutrition: NutritionResult | null;
  loadingAction: boolean;
  cameraOpen: boolean;
  photoCameraOpen: boolean;
  photoCameraRef: { current: CameraView | null };
  photoCameraReady: boolean;
  cameraPermission: boolean;
  onPickPhoto: () => void;
  onTogglePhotoCamera: () => void;
  onPhotoCameraReady: () => void;
  onCaptureFoodPhoto: () => void;
  onBarcode: () => void;
  onAnalyzeScanned: (code: string) => void;
  onToggleCamera: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      <ScreenTitle eyebrow="A LITTLE MORE FOOD FOR THOUGHT" title="Know your food." detail="Get a quick nutrition estimate from a meal photo or scan the package barcode." />
      <View style={styles.scanHero}>
        <Text style={styles.scanHeroIcon}>✳</Text>
        <Text style={styles.scanHeroTitle}>Curious what&apos;s on your plate?</Text>
        <Text style={styles.scanHeroText}>Take a meal photo for an AI estimate, or look up a packaged food label.</Text>
      </View>
      {photoUri ? <Image source={{ uri: photoUri }} style={styles.mealPreview} /> : null}
      {photoCameraOpen ? (
        <View style={styles.cameraPanel}>
          <CameraView
            ref={photoCameraRef}
            style={styles.cameraPreview}
            facing="back"
            mode="picture"
            onCameraReady={onPhotoCameraReady}
          />
          <Button
            title={photoCameraReady ? "Capture and identify food" : "Starting camera..."}
            onPress={onCaptureFoodPhoto}
            disabled={!photoCameraReady || loadingAction}
          />
          <Button title="Close camera" onPress={onTogglePhotoCamera} secondary />
        </View>
      ) : (
        <>
          <Button
            title={loadingAction ? "Analyzing your food..." : "Take a food photo"}
            onPress={onTogglePhotoCamera}
            disabled={loadingAction}
          />
          <Button title="Choose a photo from your library" onPress={onPickPhoto} secondary disabled={loadingAction} />
        </>
      )}
      {!photoCameraOpen ? (
        <>
          <View style={styles.scanDivider}><View /><Text>OR SCAN A BARCODE</Text><View /></View>
          {cameraOpen ? (
            <View style={styles.cameraPanel}>
              {cameraPermission ? (
                <CameraView
                  style={styles.cameraPreview}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128"] }}
                  onBarcodeScanned={({ data }) => onAnalyzeScanned(data)}
                />
              ) : (
                <Text style={styles.mutedText}>Allow camera permission to scan a food label.</Text>
              )}
              <Button title="Close scanner" onPress={onToggleCamera} secondary />
            </View>
          ) : (
            <Button title={cameraPermission ? "Open barcode scanner" : "Allow camera & scan"} onPress={onToggleCamera} secondary />
          )}
          <View style={styles.barcodeRow}>
            <View style={styles.barcodeField}><Field value={barcode} onChangeText={setBarcode} placeholder="Or enter barcode number" keyboardType="numeric" /></View>
            <Pressable style={styles.lookupButton} onPress={onBarcode} disabled={loadingAction}><Text style={styles.lookupText}>Look up</Text></Pressable>
          </View>
        </>
      ) : null}
      {loadingAction ? <ActivityIndicator style={styles.loadingSpace} color={colors.green} /> : null}
      {nutrition ? <NutritionCard nutrition={nutrition} /> : null}
      <Text style={styles.disclaimer}>The scanner first checks that the photo shows food. Nutrition values are estimates, not medical advice. Packaged-food data is sourced from the label database.</Text>
    </ScrollView>
  );
}

function NutritionCard({ nutrition }: { nutrition: NutritionResult }) {
  const values = [
    ["Calories", nutrition.caloriesKcal === null ? "—" : `${nutrition.caloriesKcal} kcal`],
    ["Protein", nutrition.proteinG === null ? "—" : `${nutrition.proteinG} g`],
    ["Carbs", nutrition.carbohydratesG === null ? "—" : `${nutrition.carbohydratesG} g`],
    ["Fat", nutrition.fatG === null ? "—" : `${nutrition.fatG} g`],
    ["Fiber", nutrition.fiberG === null ? "—" : `${nutrition.fiberG} g`],
    ["Sugar", nutrition.sugarG === null ? "—" : `${nutrition.sugarG} g`]
  ];
  return (
    <View style={styles.nutritionCard}>
      {!nutrition.isFood ? (
        <View style={styles.notFoodPanel}>
          <MaterialIcons name="no-food" size={28} color={colors.orange} />
          <Text style={styles.reviewHeading}>No food identified</Text>
          <Text style={styles.nutritionName}>{nutrition.name}</Text>
          <Text style={styles.mutedText}>{nutrition.notes}</Text>
          <Text style={styles.helperText}>Try again with the food clearly visible, in good light, and filling most of the frame.</Text>
        </View>
      ) : (
        <>
          <Text style={styles.eyebrow}>{nutrition.confidence === "label" ? "FROM THE PRODUCT LABEL" : nutrition.confidence === "database" ? "USDA NUTRIENT DATA" : "AI FOOD ESTIMATE"}</Text>
          <Text style={styles.nutritionName}>{nutrition.name}</Text>
          <Text style={styles.mutedText}>Serving {nutrition.servingSize}</Text>
          <View style={styles.nutritionGrid}>
            {values.map(([label, value]) => <View style={styles.nutritionValue} key={label}><Text style={styles.nutritionNumber}>{value}</Text><Text style={styles.nutritionLabel}>{label}</Text></View>)}
          </View>
          {nutrition.foodItems.length > 0 ? (
            <View style={styles.nutritionBreakdown}>
              <Text style={styles.nutritionLabel}>Detected foods</Text>
              {nutrition.foodItems.map((item, index) => (
                <View style={styles.nutritionBreakdownRow} key={`${item.name}-${index}`}>
                  <View style={styles.nutritionBreakdownName}>
                    <Text style={styles.nutritionLabel}>{item.name} · {item.portionGrams} g</Text>
                    <Text style={styles.nutritionSource}>{item.source === "usda" ? "USDA data" : "AI estimate"}</Text>
                  </View>
                  <Text style={styles.nutritionNumber}>{item.caloriesKcal === null ? "—" : `${item.caloriesKcal} kcal`}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
      {nutrition.notes ? <Text style={styles.nutritionNotes}>{nutrition.notes}</Text> : null}
    </View>
  );
}

function AccountScreen({
  account,
  orders,
  ordersLoading,
  name,
  email,
  password,
  authMode,
  loadingAction,
  onName,
  onEmail,
  onPassword,
  onAuthMode,
  onSubmit,
  onSignOut,
  onBecomeAgent,
  onConfirmReceived,
  onSubmitReview,
  onCancelOrder,
  cancellingOrder
}: {
  account: Account | null;
  orders: Order[];
  ordersLoading: boolean;
  name: string;
  email: string;
  password: string;
  authMode: "login" | "register";
  loadingAction: boolean;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onAuthMode: (value: "login" | "register") => void;
  onSubmit: () => void;
  onSignOut: () => void;
  onBecomeAgent: () => void;
  onConfirmReceived: (order: Order) => void;
  onSubmitReview: (order: Order, rating: number, comment: string) => Promise<void>;
  onCancelOrder: (order: Order) => Promise<void>;
  cancellingOrder: string;
}) {
  return (
    <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
      {account ? (
        <>
          <ScreenTitle eyebrow="YOUR SAVOR ACCOUNT" title={`Hello, ${account.name.split(" ")[0]}.`} detail={account.email} />
          <View style={styles.profileCard}>
            <Text style={styles.profileRole}>{account.role.replace("_", " ")} ACCOUNT</Text>
            {account.role === "CUSTOMER" ? <Button title="Become a delivery agent" secondary onPress={onBecomeAgent} disabled={loadingAction} /> : null}
            <Button title="Sign out" secondary onPress={onSignOut} />
          </View>
          {account.role === "CUSTOMER" ? (
            <>
              <View style={styles.sectionHeaderRow}><Text style={styles.sectionHeading}>Your <Text style={styles.italic}>orders.</Text></Text><Pressable onPress={() => {}}><Text style={styles.helperText}>{ordersLoading ? "Refreshing…" : "LIVE"}</Text></Pressable></View>
              {orders.length ? orders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  participantId={account.id}
                  onConfirm={() => onConfirmReceived(order)}
                  loadingAction={loadingAction}
                  onSubmitReview={(rating, comment) => onSubmitReview(order, rating, comment)}
                  onCancel={() => onCancelOrder(order)}
                  cancelling={cancellingOrder === order.id}
                />
              )) : (
                <View style={styles.emptyPanel}><Text style={styles.emptyEmoji}>🥡</Text><Text style={styles.cardTitle}>No orders yet</Text><Text style={styles.mutedText}>Your kitchen updates will show up here.</Text></View>
              )}
            </>
          ) : null}
          {account.role === "VENDOR" ? <Text style={styles.mutedText}>Open the Kitchen tab to manage incoming orders and assign couriers.</Text> : null}
          {account.role === "DELIVERY_AGENT" ? <Text style={styles.mutedText}>Open the Deliveries tab to see your assigned route.</Text> : null}
        </>
      ) : (
        <>
          <ScreenTitle
            eyebrow={authMode === "register" ? "COME ON IN" : "GOOD TO HAVE YOU BACK"}
            title={authMode === "register" ? "Join the table." : "Welcome back."}
            detail="Sign in to order, follow your delivery, and save your favorites."
          />
          <View style={styles.authCard}>
            {authMode === "register" ? <Field value={name} onChangeText={onName} placeholder="Your name" /> : null}
            <Field value={email} onChangeText={onEmail} placeholder="Email address" keyboardType="email-address" />
            <Field value={password} onChangeText={onPassword} placeholder="Password" secureTextEntry />
            <Button title={loadingAction ? "Please wait..." : authMode === "register" ? "Create account  →" : "Sign in  →"} onPress={onSubmit} disabled={loadingAction} />
            <Pressable onPress={() => onAuthMode(authMode === "register" ? "login" : "register")}>
              <Text style={styles.authSwitch}>{authMode === "register" ? "Already have an account? Sign in" : "New to Savor? Create an account"}</Text>
            </Pressable>
          </View>
        </>
      )}
    </ScrollView>
  );
}

function OrderCard({
  order,
  participantId,
  onConfirm,
  loadingAction,
  onSubmitReview,
  onCancel,
  cancelling
}: {
  order: Order;
  participantId: string;
  onConfirm: () => void;
  loadingAction: boolean;
  onSubmitReview: (rating: number, comment: string) => Promise<void>;
  onCancel: () => Promise<void>;
  cancelling: boolean;
}) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const statusIndex = orderSteps.indexOf(order.status);
  const otherReviews = order.store.reviews?.filter((review) => review.id !== order.review?.id) ?? [];
  const canCancel = ["PENDING", "CONFIRMED", "PREPARING", "READY"].includes(order.status);

  async function submitReview() {
    if (comment.trim().length < 5 || comment.trim().length > 1000 || reviewSaving) return;
    setReviewSaving(true);
    setReviewError("");
    try {
      await onSubmitReview(rating, comment);
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : "Could not save your review.");
    } finally {
      setReviewSaving(false);
    }
  }

  function confirmCancellation() {
    Alert.alert(
      "Cancel this order?",
      "You can cancel before the order is out for delivery.",
      [
        { text: "Keep order", style: "cancel" },
        { text: "Cancel order", style: "destructive", onPress: () => { void onCancel(); } }
      ]
    );
  }

  return (
    <View style={styles.orderCard}>
      <View style={styles.orderTitleRow}>
        <View style={styles.flexOne}><Text style={styles.orderId}>ORDER {order.id.slice(-8).toUpperCase()}</Text><Text style={styles.cardTitle}>{order.store.name}</Text></View>
        <Text style={styles.orderStatus}>{statuses[order.status]}</Text>
      </View>
      <Text style={styles.orderAddress}>{order.deliveryAddress}</Text>
      {order.status !== "CANCELLED" ? (
        <View style={styles.progressRow}>
          {orderSteps.map((step, index) => <View style={[styles.progressDot, index <= statusIndex && statusIndex >= 0 && styles.progressDotComplete]} key={step} />)}
        </View>
      ) : null}
      {order.deliveryAgent ? (
        <View style={styles.courierNote}>
          <Text style={styles.courierName}>Courier · {order.deliveryAgent.name}</Text>
          <Text style={styles.helperText}>
            {order.deliveryAgent.deliveryLatitude === null
              ? "Waiting for their latest location."
              : `Location ${order.deliveryAgent.deliveryLatitude.toFixed(4)}, ${order.deliveryAgent.deliveryLongitude?.toFixed(4) ?? ""}`}
          </Text>
        </View>
      ) : null}
      <View style={styles.orderItems}>{order.items.map((item) => <Text style={styles.orderItem} key={item.id}>{item.quantity} × {item.name}</Text>)}</View>
      <SummaryLine label="Order total" value={formatMoney(order.total, order.store.currency)} bold />
      <OrderChat
        orderId={order.id}
        participantId={participantId}
        participantRole="CUSTOMER"
        otherParticipantName={order.store.name}
        unreadMessageCount={order.unreadMessageCount}
        whatsappNumber={order.store.whatsappNumber}
        storeName={order.store.name}
      />
      {order.status === "OUT_FOR_DELIVERY" ? <Button title={loadingAction ? "Confirming..." : "I received my order"} onPress={onConfirm} disabled={loadingAction} /> : null}
      {order.status === "DELIVERED" ? (
        <>
          <Text style={styles.deliveredLabel}>✓ Delivered</Text>
          {order.review ? (
            <View style={styles.reviewPanel}>
              <Text style={styles.reviewHeading}>Your review</Text>
              <Text style={styles.reviewStars}>{"★".repeat(order.review.rating)}{"☆".repeat(5 - order.review.rating)}</Text>
              <Text style={styles.reviewComment}>{order.review.comment}</Text>
            </View>
          ) : (
            <View style={styles.reviewPanel}>
              <Text style={styles.reviewHeading}>How was your order?</Text>
              <View style={styles.ratingPicker}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${value} out of 5`}
                    accessibilityState={{ selected: rating === value }}
                    onPress={() => setRating(value)}
                    style={styles.ratingButton}
                  >
                    <MaterialIcons name={value <= rating ? "star" : "star-border"} size={28} color={colors.orange} />
                  </Pressable>
                ))}
              </View>
              <TextInput
                style={[styles.field, styles.reviewInput]}
                value={comment}
                onChangeText={setComment}
                placeholder="Tell others what you thought (5–1000 characters)"
                placeholderTextColor="#a1a398"
                multiline
                maxLength={1000}
                textAlignVertical="top"
              />
              {reviewError ? <Text style={styles.reviewError}>{reviewError}</Text> : null}
              <Button
                title={reviewSaving ? "Sending your review..." : "Submit review"}
                onPress={() => void submitReview()}
                disabled={reviewSaving || comment.trim().length < 5}
              />
            </View>
          )}
          {otherReviews.length ? (
            <View style={styles.otherReviews}>
              <Text style={styles.reviewHeading}>More from {order.store.name}</Text>
              {otherReviews.map((review) => (
                <View style={styles.otherReview} key={review.id}>
                  <Text style={styles.reviewAuthor}>{review.customer.name} · {"★".repeat(review.rating)}</Text>
                  <Text style={styles.reviewComment}>{review.comment}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
      {canCancel ? (
        <Pressable
          accessibilityRole="button"
          onPress={confirmCancellation}
          disabled={cancelling}
          style={({ pressed }) => [styles.cancelOrderButton, pressed && styles.pressedButton]}
        >
          <Text style={styles.cancelOrderText}>{cancelling ? "Cancelling order..." : "Cancel this order"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function DeliveryScreen({
  orders,
  sharingLocation,
  onReload,
  onToggleLocation
}: {
  orders: Order[];
  sharingLocation: boolean;
  onReload: () => void;
  onToggleLocation: () => void;
}) {
  const active = orders.some((order) => order.status === "OUT_FOR_DELIVERY");
  return (
    <ScrollView contentContainerStyle={styles.screenContent} refreshControl={<RefreshControl refreshing={false} onRefresh={onReload} tintColor={colors.green} />}>
      <ScreenTitle eyebrow="DELIVERY PARTNER" title="Your route." detail="Your assigned orders, all in one place." />
      <View style={styles.locationPanel}>
        <View style={styles.flexOne}><Text style={styles.cardTitle}>{sharingLocation ? "Sharing live location" : "Location sharing is off"}</Text><Text style={styles.helperText}>Your location is shared only while this app is open and you have an active delivery.</Text></View>
        <Button title={sharingLocation ? "Stop" : "Share"} onPress={onToggleLocation} disabled={!active && !sharingLocation} secondary />
      </View>
      {orders.length ? orders.map((order) => (
        <View key={order.id} style={styles.orderCard}>
          <Text style={styles.orderId}>ORDER {order.id.slice(-8).toUpperCase()}</Text>
          <Text style={styles.cardTitle}>{order.store.name}</Text>
          <Text style={styles.orderAddress}>{order.deliveryAddress}</Text>
          <Text style={styles.helperText}>Customer · {order.customerName}</Text>
          <Text style={styles.orderStatus}>{statuses[order.status]}</Text>
        </View>
      )) : <View style={styles.emptyPanel}><Text style={styles.emptyEmoji}>↗</Text><Text style={styles.cardTitle}>No deliveries assigned</Text><Text style={styles.mutedText}>Orders assigned by your vendor will appear here.</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.paper },
  bootScreen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, backgroundColor: colors.paper },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingTop: Platform.OS === "android" ? 36 : 58, paddingBottom: 13, backgroundColor: colors.paper },
  brand: { color: colors.green, fontSize: 28, fontWeight: "800", letterSpacing: -2 },
  brandDot: { color: colors.orange },
  topBarCaption: { marginTop: -3, color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
  topBag: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 22, backgroundColor: colors.card },
  bagBadge: { position: "absolute", top: -3, right: -3, minWidth: 17, height: 17, overflow: "hidden", borderRadius: 9, backgroundColor: colors.orange, color: "white", fontSize: 9, fontWeight: "800", textAlign: "center", lineHeight: 17 },
  errorBanner: { marginHorizontal: 16, marginBottom: 6, borderRadius: 8, padding: 10, backgroundColor: "#f8eae6" },
  errorText: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  noticeBanner: { marginHorizontal: 16, marginBottom: 6, borderRadius: 9, padding: 12, backgroundColor: "#edf4e9", color: colors.green, fontSize: 12, lineHeight: 18 },
  listContent: { paddingHorizontal: 16, paddingBottom: 24 },
  carousel: { marginBottom: 14 },
  carouselSlide: { paddingHorizontal: 1 },
  carouselCard: { position: "relative", minHeight: 266, overflow: "hidden", justifyContent: "center", borderRadius: 17, paddingHorizontal: 20, paddingVertical: 18 },
  carouselIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", marginBottom: 13, borderRadius: 14, backgroundColor: "#ffffffb8" },
  carouselEyebrow: { color: "#687b61", fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
  carouselTitle: { maxWidth: 255, marginTop: 8, color: colors.ink, fontSize: 25, fontWeight: "700", letterSpacing: -1.2, lineHeight: 29 },
  carouselBody: { maxWidth: 280, marginTop: 8, color: "#73796f", fontSize: 11, lineHeight: 17 },
  carouselAction: { alignSelf: "flex-start", minHeight: 42, flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, borderRadius: 9, paddingHorizontal: 13, backgroundColor: colors.green },
  carouselActionText: { color: "white", fontSize: 10, fontWeight: "700" },
  carouselDecoration: { position: "absolute", right: 3, bottom: 3 },
  carouselDots: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 9 },
  carouselDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#cfd4c9" },
  carouselDotActive: { width: 21, backgroundColor: colors.green },
  nearbyPanel: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 19, borderWidth: 1, borderColor: colors.line, borderRadius: 11, paddingVertical: 10, paddingLeft: 13, paddingRight: 10, backgroundColor: colors.card },
  nearbyCopy: { flex: 1 },
  nearbyCount: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  nearbyButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: colors.greenLight },
  vendorInvite: { marginBottom: 24, borderWidth: 1, borderColor: "#e5ded1", borderRadius: 13, padding: 15, backgroundColor: "#f6f1e7" },
  vendorInviteIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", marginBottom: 10, borderRadius: 13, backgroundColor: colors.card },
  vendorInviteEyebrow: { color: "#7c8277", fontSize: 8, fontWeight: "800", letterSpacing: 1.3 },
  vendorInviteTitle: { marginTop: 5, color: colors.ink, fontSize: 18, fontWeight: "700" },
  vendorInviteBody: { marginTop: 5, color: colors.muted, fontSize: 11, lineHeight: 17 },
  menuHeading: { marginBottom: 12 },
  eyebrow: { color: "#7c8277", fontSize: 9, fontWeight: "800", letterSpacing: 1.35 },
  sectionHeading: { marginTop: 5, color: colors.ink, fontSize: 23, fontWeight: "700", letterSpacing: -1.2 },
  italic: { color: colors.orange, fontStyle: "italic", fontWeight: "500" },
  search: { height: 48, marginBottom: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 14, backgroundColor: colors.card, color: colors.ink, fontSize: 14 },
  categoryRow: { gap: 8, paddingBottom: 16 },
  categoryChip: { minHeight: 38, justifyContent: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: colors.card },
  categoryChipSelected: { borderColor: colors.green, backgroundColor: colors.green },
  categoryText: { color: colors.muted, fontSize: 9, fontWeight: "600" },
  categoryTextSelected: { color: "white" },
  productRow: { justifyContent: "space-between", gap: 10, marginBottom: 10 },
  productCard: { flex: 1, minWidth: 0, overflow: "hidden", borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.card },
  productImage: { width: "100%", height: 116, backgroundColor: "#e9e7dc" },
  productBody: { minHeight: 150, padding: 10 },
  productStore: { color: "#85897f", fontSize: 9, fontWeight: "700" },
  productName: { minHeight: 38, marginTop: 5, color: colors.ink, fontSize: 13, fontWeight: "700", lineHeight: 18 },
  productDescription: { minHeight: 34, marginTop: 5, color: colors.muted, fontSize: 10, lineHeight: 15 },
  variantList: { maxHeight: 35, marginTop: 6 },
  variantChip: { minHeight: 31, justifyContent: "center", marginRight: 5, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5 },
  variantChipSelected: { borderColor: "#b7c8ad", backgroundColor: colors.greenLight },
  variantText: { color: colors.muted, fontSize: 9 },
  variantTextSelected: { color: colors.green, fontWeight: "700" },
  productFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: "auto", paddingTop: 8 },
  productPrice: { color: colors.green, fontSize: 11, fontWeight: "800" },
  addButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: colors.green },
  noResults: { paddingVertical: 35, color: colors.muted, fontSize: 11, textAlign: "center" },
  loadingSpace: { padding: 20 },
  screenContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 34 },
  screenTitle: { marginBottom: 19 },
  screenHeading: { marginTop: 6, color: colors.ink, fontSize: 30, fontWeight: "700", letterSpacing: -1.6 },
  mutedText: { marginTop: 5, color: colors.muted, fontSize: 12, lineHeight: 18 },
  emptyPanel: { alignItems: "center", justifyContent: "center", marginTop: 24, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 24, backgroundColor: colors.card },
  emptyEmoji: { marginBottom: 8, fontSize: 28 },
  cardTitle: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  field: { minHeight: 48, marginTop: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.ink, fontSize: 14 },
  multilineField: { minHeight: 70, paddingTop: 11 },
  button: { minHeight: 46, alignItems: "center", justifyContent: "center", marginTop: 10, borderRadius: 9, paddingHorizontal: 14, backgroundColor: colors.green },
  buttonText: { color: "white", fontSize: 12, fontWeight: "700" },
  secondaryButton: { borderWidth: 1, borderColor: "#d9e2d4", backgroundColor: colors.card },
  secondaryButtonText: { color: colors.green },
  disabledButton: { opacity: 0.55 },
  pressedButton: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  helperText: { marginTop: 7, color: colors.muted, fontSize: 10, lineHeight: 15 },
  cartLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 9, padding: 12, backgroundColor: colors.card },
  cartLineCopy: { flex: 1 },
  cartStore: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  cartName: { marginTop: 4, color: colors.ink, fontSize: 12, fontWeight: "700" },
  cartPrice: { marginTop: 5, color: colors.green, fontSize: 12, fontWeight: "700" },
  quantityControl: { flexDirection: "row", alignItems: "center", gap: 9 },
  quantityButton: { width: 26, height: 26, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.greenLight },
  quantityText: { color: colors.green, fontSize: 11, fontWeight: "700" },
  summaryCard: { marginTop: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 9, padding: 13, backgroundColor: colors.card },
  currencySummaryGroup: { marginBottom: 6, paddingBottom: 6 },
  summaryLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  summaryLabel: { color: colors.muted, fontSize: 10 },
  summaryValue: { color: colors.ink, fontSize: 10 },
  summaryBold: { color: colors.ink, fontWeight: "800" },
  summaryDivider: { height: 1, marginVertical: 5, backgroundColor: colors.line },
  checkoutCard: { marginTop: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 14, backgroundColor: colors.card },
  disclaimer: { marginTop: 14, color: "#92958b", fontSize: 8, lineHeight: 14 },
  scanHero: { alignItems: "center", marginBottom: 14, borderRadius: 13, padding: 20, backgroundColor: "#e9eee3" },
  scanHeroIcon: { color: colors.orange, fontSize: 29 },
  scanHeroTitle: { marginTop: 6, color: colors.ink, fontSize: 17, fontWeight: "700", textAlign: "center" },
  scanHeroText: { maxWidth: 275, marginTop: 6, color: colors.muted, fontSize: 9, lineHeight: 15, textAlign: "center" },
  mealPreview: { width: "100%", height: 185, marginBottom: 9, borderRadius: 10 },
  scanDivider: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 15 },
  scanDividerText: { color: colors.muted, fontSize: 7, fontWeight: "700", letterSpacing: 1 },
  cameraPanel: { overflow: "hidden", borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 8, backgroundColor: colors.card },
  cameraPreview: { height: 205, overflow: "hidden", borderRadius: 7 },
  barcodeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7 },
  barcodeField: { flex: 1 },
  lookupButton: { minHeight: 43, justifyContent: "center", marginTop: 9, borderRadius: 7, paddingHorizontal: 13, backgroundColor: colors.green },
  lookupText: { color: "white", fontSize: 9, fontWeight: "700" },
  nutritionCard: { marginTop: 15, borderWidth: 1, borderColor: colors.line, borderRadius: 11, padding: 14, backgroundColor: colors.card },
  notFoodPanel: { alignItems: "flex-start", gap: 5 },
  nutritionName: { marginTop: 7, color: colors.ink, fontSize: 17, fontWeight: "700" },
  nutritionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  nutritionValue: { width: "31%", minHeight: 52, justifyContent: "center", borderRadius: 7, padding: 8, backgroundColor: "#f4f5ef" },
  nutritionNumber: { color: colors.green, fontSize: 10, fontWeight: "800" },
  nutritionLabel: { marginTop: 3, color: colors.muted, fontSize: 7 },
  nutritionBreakdown: { gap: 7, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 9 },
  nutritionBreakdownRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  nutritionBreakdownName: { flex: 1 },
  nutritionSource: { marginTop: 2, color: colors.muted, fontSize: 7 },
  nutritionNotes: { marginTop: 9, color: colors.muted, fontSize: 9, lineHeight: 14 },
  profileCard: { gap: 5, marginBottom: 22, borderWidth: 1, borderColor: colors.line, borderRadius: 11, padding: 14, backgroundColor: colors.card },
  profileRole: { alignSelf: "flex-start", marginBottom: 4, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: colors.greenLight, color: colors.green, fontSize: 7, fontWeight: "800" },
  sectionHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  authCard: { borderWidth: 1, borderColor: colors.line, borderRadius: 11, padding: 15, backgroundColor: colors.card },
  authSwitch: { marginTop: 15, color: colors.green, fontSize: 9, fontWeight: "700", textAlign: "center" },
  orderCard: { gap: 9, marginBottom: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 13, backgroundColor: colors.card },
  orderTitleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  flexOne: { flex: 1 },
  orderId: { color: colors.muted, fontSize: 7, fontWeight: "800", letterSpacing: 1 },
  orderStatus: { alignSelf: "flex-start", borderRadius: 14, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: colors.greenLight, color: colors.green, fontSize: 7, fontWeight: "700" },
  orderAddress: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  progressRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 3 },
  progressDot: { width: 12, height: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.paper },
  progressDotComplete: { borderColor: colors.green, backgroundColor: colors.green },
  courierNote: { borderRadius: 7, padding: 9, backgroundColor: "#f3f5ef" },
  courierName: { color: colors.green, fontSize: 9, fontWeight: "700" },
  orderItems: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 8 },
  orderItem: { marginBottom: 4, color: colors.muted, fontSize: 9 },
  deliveredLabel: { color: colors.green, fontSize: 9, fontWeight: "700" },
  reviewPanel: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 10 },
  reviewHeading: { color: colors.ink, fontSize: 11, fontWeight: "800" },
  reviewStars: { marginTop: 5, color: colors.orange, fontSize: 17, letterSpacing: 2 },
  reviewComment: { marginTop: 4, color: colors.muted, fontSize: 10, lineHeight: 16 },
  ratingPicker: { flexDirection: "row", gap: 2, marginTop: 5 },
  ratingButton: { minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" },
  reviewInput: { minHeight: 88, marginTop: 4, paddingTop: 10 },
  reviewError: { marginTop: 5, color: colors.danger, fontSize: 10, lineHeight: 15 },
  otherReviews: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 10 },
  otherReview: { marginTop: 8, borderRadius: 7, padding: 9, backgroundColor: "#f4f5ef" },
  reviewAuthor: { color: colors.green, fontSize: 9, fontWeight: "700" },
  cancelOrderButton: { alignSelf: "flex-start", minHeight: 42, justifyContent: "center", paddingHorizontal: 10 },
  cancelOrderText: { color: colors.danger, fontSize: 11, fontWeight: "700" },
  assignmentArea: { gap: 7, borderTopWidth: 1, borderColor: colors.line, paddingTop: 9 },
  agentChoice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: colors.line, borderRadius: 7, padding: 9 },
  agentChoiceText: { color: colors.ink, fontSize: 9 },
  assignedLabel: { color: colors.green, fontSize: 7, fontWeight: "800" },
  locationPanel: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 12, backgroundColor: colors.card },
  tabBar: { minHeight: 61, flexDirection: "row", alignItems: "center", justifyContent: "space-around", borderTopWidth: 1, borderColor: colors.line, paddingBottom: Platform.OS === "ios" ? 14 : 4, backgroundColor: colors.card },
  tabItem: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", paddingVertical: 7 },
  tabLabel: { marginTop: 3, color: "#92958b", fontSize: 9, fontWeight: "600" },
  tabActive: { color: colors.green, fontWeight: "800" }
});
