"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { API_BASE, ApiError, apiRequest } from "@/lib/api";
import OrderChat from "@/app/components/order-chat";
import StyledSelect, { type StyledSelectOption } from "@/app/components/styled-select";
import VendorMenuSuggestions from "@/app/components/vendor-menu-suggestions";
import { getCurrentCoordinates, type Coordinates } from "@/lib/geolocation";
import { productImageUrl, uploadProductImage } from "@/lib/product-image";
import type { VendorProduct, VendorProductVariant, VendorStore } from "@/lib/vendor-store";
import { productCategories } from "@/lib/product-categories";
import { formatCurrency, storeCurrencies } from "@/lib/store-currency";
import type { MenuSuggestion } from "@/lib/menu-suggestions";
import { useToast } from "@/app/components/toast-provider";
import { authSchema, createStoreSchema, productPhotoSchema, productSchema, registrationPasswordSchema } from "@/lib/validation";

const cuisines = ["African", "American", "Bakery", "Bowls", "Desserts", "Healthy", "Italian", "Mexican", "Nigerian", "Other", "West African"];
const categoryOptions: StyledSelectOption[] = productCategories.map((category) => ({
  value: category,
  label: category,
  badge: category.slice(0, 2).toUpperCase()
}));
const currencyOptions: StyledSelectOption[] = storeCurrencies.map(({ code, label }) => ({
  value: code,
  label,
  badge: code
}));
const fallbackImage =
  "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85";
type Account = { id: string; name: string; email: string; role: "CUSTOMER" | "VENDOR" | "DELIVERY_AGENT" };
type DeliveryAgent = { id: string; name: string };
type ProductVariantInput = { id?: string; name: string; price: string };
type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";
type VendorOrder = {
  id: string;
  unreadMessageCount: number;
  status: OrderStatus;
  customerName: string;
  deliveryAddress: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
  deliveryAgent: {
    id: string;
    name: string;
    deliveryLatitude: number | null;
    deliveryLongitude: number | null;
    deliveryLocationUpdatedAt: string | null;
  } | null;
  customer: { id: string; name: string; email: string };
  items: Array<{ id: string; name: string; unitPrice: number; quantity: number }>;
};
const activeStatuses: OrderStatus[] = [
  "PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY"
];
const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  PREPARING: "Preparing",
  READY: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};
const allowedNextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "PREPARING",
  PREPARING: "READY",
  READY: "OUT_FOR_DELIVERY"
};

export default function VendorPage() {
  const { notify } = useToast();
  const router = useRouter();
  const [user, setUser] = useState<Account | null>(null);
  const [store, setStore] = useState<VendorStore | null>(null);
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [deliveryAgents, setDeliveryAgents] = useState<DeliveryAgent[]>([]);
  const [deliveryAgentsLoading, setDeliveryAgentsLoading] = useState(true);
  const [deliveryAgentsUpdatedAt, setDeliveryAgentsUpdatedAt] = useState<Date | null>(null);
  const [selectedAgents, setSelectedAgents] = useState<Record<string, string>>({});
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [liveConnected, setLiveConnected] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState("");
  const [deliveryNotice, setDeliveryNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [tagline, setTagline] = useState("");
  const [cuisine, setCuisine] = useState(cuisines[0]);
  const [storeCurrency, setStoreCurrency] = useState("USD");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [storeCoordinates, setStoreCoordinates] = useState<Coordinates | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [productName, setProductName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productVariants, setProductVariants] = useState<ProductVariantInput[]>([]);
  const [productCategory, setProductCategory] = useState<string>(productCategories[0]);
  const [productImage, setProductImage] = useState("");
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [productImagePreview, setProductImagePreview] = useState("");
  const [imageInputKey, setImageInputKey] = useState(0);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const activeOrderCount = useMemo(
    () => orders.filter((order) => activeStatuses.includes(order.status)).length,
    [orders]
  );
  const pendingOrderCount = useMemo(
    () => orders.filter((order) => order.status === "PENDING").length,
    [orders]
  );
  const money = (amount: number) => formatCurrency(amount, store?.currency ?? storeCurrency);
  const totalRevenue = useMemo(() => {
    return orders
      .filter((order) => order.status !== "CANCELLED")
      .reduce((total, order) => total + order.subtotal, 0);
  }, [orders]);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const { user: account } = await apiRequest<{ user: Account }>("/auth/me");
        if (!active) return;
        if (account.role !== "VENDOR") {
          setUser(account);
          return;
        }
        setUser(account);
        try {
          const ownedStore = await apiRequest<VendorStore>("/stores/me");
          if (active) {
            setStore(ownedStore);
            setStoreCurrency(ownedStore.currency);
          }
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 404) return;
          throw cause;
        }
      } catch (cause) {
        if (!active) return;
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : "Could not load your vendor dashboard.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDashboard();
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (productImagePreview) URL.revokeObjectURL(productImagePreview);
  }, [productImagePreview]);

  useEffect(() => {
    const storeId = store?.id;
    if (user?.role !== "VENDOR" || !storeId) return;
    let active = true;
    async function refreshOrders() {
      try {
        const latest = await apiRequest<VendorOrder[]>("/orders/vendor");
        if (active) setOrders(latest);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not refresh your orders.");
      }
    }
    void refreshOrders().finally(() => { if (active) setOrdersLoading(false); });

    const source = new EventSource(`${API_BASE}/orders/vendor/events`, { withCredentials: true });
    source.onopen = () => { if (active) setLiveConnected(true); };
    source.onerror = () => { if (active) setLiveConnected(false); };
    source.addEventListener("order.updated", () => { void refreshOrders(); });
    source.addEventListener("delivery.confirmed", () => {
      setDeliveryNotice("A customer confirmed their delivery. The order board has been updated.");
      void refreshOrders();
    });
    source.addEventListener("message.created", () => { void refreshOrders(); });
    const fallback = window.setInterval(() => { void refreshOrders(); }, 15_000);

    return () => {
      active = false;
      source.close();
      window.clearInterval(fallback);
    };
  }, [user?.role, store?.id]);

  useEffect(() => {
    if (user?.role !== "VENDOR" || !store?.id) return;
    let active = true;
    const loadAgents = () => apiRequest<DeliveryAgent[]>("/orders/vendor/delivery-agents")
      .then((agents) => {
        if (!active) return;
        setDeliveryAgents(agents);
        setDeliveryAgentsUpdatedAt(new Date());
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load delivery agents.");
      })
      .finally(() => { if (active) setDeliveryAgentsLoading(false); });
    void loadAgents();
    const refresh = window.setInterval(() => { void loadAgents(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, [user?.role, store?.id]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const registering = authMode === "register";
    const parsed = authSchema.safeParse({
      name: registering ? authName : undefined,
      email: authEmail,
      password: authPassword
    });
    const passwordResult = registering ? registrationPasswordSchema.safeParse(authPassword) : null;
    if (!parsed.success || passwordResult?.success === false) {
      const message = !parsed.success
        ? parsed.error.issues[0]?.message ?? "Check your details and try again."
        : passwordResult?.success === false
          ? passwordResult.error.issues[0]?.message ?? "Choose a stronger password."
          : "Check your details and try again.";
      setError(message);
      notify(message, "error");
      return;
    }
    setAuthBusy(true);
    setError("");
    try {
      if (authMode === "register") {
        await apiRequest<{ message: string }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: parsed.data.name, email: parsed.data.email, password: parsed.data.password })
        });
      }
      const { user: account } = await apiRequest<{ user: Account }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: parsed.data.email, password: parsed.data.password })
      });
      setUser(account);
      setError("");
      if (account.role === "VENDOR") {
        notify("Welcome to your Savor kitchen.", "success");
        router.replace("/vendor/dashboard");
        return;
      }
      setStore(null);
      notify("Welcome to your Savor kitchen.", "success");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not sign in. Please try again.";
      setError(message);
      notify(message, "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function becomeVendor() {
    setAuthBusy(true);
    setError("");
    try {
      const { user: account } = await apiRequest<{ user: Account }>("/auth/become-vendor", {
        method: "POST"
      });
      setUser(account);
      setStore(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not activate vendor access.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function createStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createStoreSchema.safeParse({
      name: storeName,
      tagline,
      cuisine,
      description,
      location,
      currency: storeCurrency,
      whatsappNumber
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Check your store details.";
      setError(message);
      notify(message, "error");
      return;
    }
    setError("");
    try {
      setStore(await apiRequest<VendorStore>("/stores", {
        method: "POST",
        body: JSON.stringify({
          ...parsed.data,
          ...(parsed.data.whatsappNumber ? { whatsappNumber: parsed.data.whatsappNumber } : {}),
          ...(storeCoordinates ?? {})
        })
      }));
      notify("Your kitchen is ready on Savor.", "success");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not create your store.";
      setError(message);
      notify(message, "error");
    }
  }

  async function setStoreLocation() {
    setLocationBusy(true);
    setLocationNotice("");
    try {
      const coordinates = await getCurrentCoordinates();
      setStoreCoordinates(coordinates);
      if (store) {
        const updated = await apiRequest<VendorStore>("/stores/me/location", {
          method: "PATCH",
          body: JSON.stringify(coordinates)
        });
        setStore(updated);
        setLocationNotice("Store location updated. Nearby customers can now find you.");
      } else {
        setLocationNotice("Location added. Nearby customers can now find your store.");
      }
    } catch (cause) {
      setLocationNotice(cause instanceof Error ? cause.message : "Could not update your store location.");
    } finally {
      setLocationBusy(false);
    }
  }

  function resetProductForm() {
    if (productImagePreview) URL.revokeObjectURL(productImagePreview);
    setEditingProductId(null);
    setProductName("");
    setProductDescription("");
    setProductPrice("");
    setProductVariants([]);
    setProductCategory(productCategories[0]);
    setProductImage("");
    setProductImageFile(null);
    setProductImagePreview("");
    setImageInputKey((key) => key + 1);
  }

  function editProduct(product: VendorProduct) {
    if (productImagePreview) URL.revokeObjectURL(productImagePreview);
    setEditingProductId(product.id);
    setProductName(product.name);
    setProductDescription(product.description);
    setProductPrice(String(product.price));
    setProductVariants((product.variants ?? []).map((variant: VendorProductVariant) => ({
      id: variant.id,
      name: variant.name,
      price: String(variant.price)
    })));
    setProductCategory(product.category);
    setProductImage(product.image.startsWith("/uploads/") ? "" : product.image);
    setProductImageFile(null);
    setProductImagePreview("");
    setImageInputKey((key) => key + 1);
    setError("");
    document.getElementById("vendor-product-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function selectProductImage(file: File | undefined) {
    if (!file) return;
    const parsed = productPhotoSchema.safeParse(file);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Choose a valid food photo.";
      setError(message);
      notify(message, "error");
      return;
    }
    if (productImagePreview) URL.revokeObjectURL(productImagePreview);
    setError("");
    setProductImagePreview(URL.createObjectURL(file));
    setProductImageFile(file);
  }

  function applyMenuSuggestion(suggestion: MenuSuggestion) {
    setProductName(suggestion.name);
    setProductDescription(suggestion.description);
    setError("");
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!store) return;
    const parsed = productSchema.safeParse({
      name: productName,
      description: productDescription,
      price: productPrice,
      category: productCategory,
      image: productImage,
      variants: productVariants
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Check the menu item details.";
      setError(message);
      notify(message, "error");
      return;
    }
    const variants = parsed.data.variants;
    const price = variants.length
      ? Math.min(...variants.map((variant) => variant.price))
      : Number(parsed.data.price);
    const wasEditing = Boolean(editingProductId);
    setSavingProduct(true);
    setError("");
    try {
      const image = productImageFile
        ? await uploadProductImage(productImageFile)
        : productImage.trim() || (editingProductId ? undefined : fallbackImage);
      const payload = {
        name: parsed.data.name,
        description: parsed.data.description,
        price,
        category: parsed.data.category,
        variants,
        ...(image ? { image } : {})
      };
      const product = await apiRequest<VendorProduct>(
        editingProductId
          ? `/stores/me/products/${encodeURIComponent(editingProductId)}`
          : "/stores/me/products",
        {
          method: editingProductId ? "PATCH" : "POST",
          body: JSON.stringify(payload)
        }
      );
      setStore((current) => current ? {
        ...current,
        products: editingProductId
          ? current.products.map((item) => item.id === product.id ? product : item)
          : [product, ...current.products]
      } : current);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
      resetProductForm();
      notify(wasEditing ? "Menu item updated." : "Dish added to your store.", "success");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not add this menu item.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingProduct(false);
    }
  }

  async function removeProduct(productId: string) {
    if (!store) return;
    setError("");
    try {
      await apiRequest(`/stores/me/products/${encodeURIComponent(productId)}`, { method: "DELETE" });
      setStore({ ...store, products: store.products.filter((product) => product.id !== productId) });
      if (editingProductId === productId) resetProductForm();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove this menu item.");
    }
  }

  async function toggleStore() {
    if (!store) return;
    setError("");
    try {
      const updated = await apiRequest<VendorStore>(
        `/stores/me/status?open=${String(!store.isOpen)}`,
        { method: "POST" }
      );
      setStore(updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your store status.");
    }
  }

  async function updateOrderStatus(order: VendorOrder, status: OrderStatus) {
    setUpdatingOrderId(order.id);
    setError("");
    try {
      const updated = await apiRequest<VendorOrder>(
        `/orders/vendor/${encodeURIComponent(order.id)}/status`,
        { method: "PATCH", body: JSON.stringify({ status }) }
      );
      setOrders((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the order status.");
    } finally {
      setUpdatingOrderId("");
    }
  }

  async function assignDeliveryAgent(order: VendorOrder) {
    const agentId = selectedAgents[order.id] ?? order.deliveryAgent?.id ?? "";
    setUpdatingOrderId(order.id);
    setError("");
    try {
      const updated = await apiRequest<VendorOrder>(
        `/orders/vendor/${encodeURIComponent(order.id)}/delivery-agent`,
        { method: "PATCH", body: JSON.stringify({ agentId: agentId || null }) }
      );
      setOrders((current) => current.map((item) => item.id === updated.id ? updated : item));
      setSelectedAgents((current) => ({ ...current, [order.id]: updated.deliveryAgent?.id ?? "" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not assign this delivery agent.");
    } finally {
      setUpdatingOrderId("");
    }
  }

  async function refreshDeliveryAgents() {
    setDeliveryAgentsLoading(true);
    setError("");
    try {
      setDeliveryAgents(await apiRequest<DeliveryAgent[]>("/orders/vendor/delivery-agents"));
      setDeliveryAgentsUpdatedAt(new Date());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load delivery agents.");
    } finally {
      setDeliveryAgentsLoading(false);
    }
  }

  async function signOut() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      setUser(null);
      setStore(null);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  if (loading) {
    return <main className="vendor-page"><p className="vendor-loading">Loading your kitchen...</p></main>;
  }

  return (
    <main className="vendor-page">
      <header className="vendor-header">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        {user && <button className="vendor-signout" onClick={() => void signOut()}>Sign out</button>}
        <Link className="back-to-market" href="/">← Back to the marketplace</Link>
      </header>

      <section className="vendor-intro">
        <div className="eyebrow"><span className="eyebrow-line" /> THE SAVOUR SIDE OF SELLING</div>
        <h1>Your kitchen.<br />Your <em>little corner</em> of Savor.</h1>
        <p>Start with a customer account, then activate vendor access to set up your storefront and share your menu with neighbors.</p>
        <div className="vendor-steps">
          <span><i>01</i> Create your account</span>
          <span><i>02</i> Activate vendor access</span>
          <span><i>03</i> Create your store</span>
        </div>
      </section>

      {error && <p className="vendor-alert" role="alert">{error}</p>}
      {deliveryNotice && <p className="delivery-vendor-notice" role="status">{deliveryNotice}</p>}

      {user?.role === "CUSTOMER" ? (
        <section className="vendor-panel create-store-panel">
          <div className="vendor-panel-heading">
            <span className="vendor-panel-icon">☺</span>
            <div><span className="eyebrow">STEP 1 COMPLETE</span><h2>Your customer account is ready</h2></div>
          </div>
          <p className="vendor-panel-copy">You&apos;re signed in as {user.name}. Continue to activate vendor access on this account, then you can create your store.</p>
          <button className="vendor-primary" disabled={authBusy} onClick={() => void becomeVendor()}>
            {authBusy ? "Setting up vendor access..." : "Continue as a vendor"} <span>→</span>
          </button>
          <button className="account-switch" onClick={() => void signOut()}>Sign out instead</button>
        </section>
      ) : !user ? (
        <section className="vendor-panel create-store-panel">
          <div className="vendor-panel-heading">
            <span className="vendor-panel-icon">↗</span>
            <div><span className="eyebrow">YOUR KITCHEN STARTS HERE</span><h2>{authMode === "register" ? "Create your account first" : "Welcome back"}</h2></div>
          </div>
          <p className="vendor-panel-copy">Create a customer account first. Once you&apos;re signed in, you can activate vendor access and set up your store.</p>
          <form className="vendor-form" onSubmit={submitAuth}>
            {authMode === "register" && <label className="vendor-field-wide">Your name<input required minLength={2} maxLength={80} value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Alex Morgan" /></label>}
            <label className="vendor-field-wide">Email address<input required type="email" maxLength={254} autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" /></label>
            <label className="vendor-field-wide">Password<input required type="password" minLength={authMode === "register" ? 10 : 1} maxLength={72} autoComplete={authMode === "register" ? "new-password" : "current-password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder={authMode === "register" ? "At least 10 characters" : "Your password"} /></label>
            <button className="vendor-primary vendor-field-wide" type="submit" disabled={authBusy}>{authBusy ? "Please wait..." : authMode === "register" ? "Create account" : "Sign in"} <span>→</span></button>
          </form>
          <p className="vendor-auth-switch">
            {authMode === "register" ? "Already have a vendor account?" : "New to Savor?"}{" "}
            <button onClick={() => { setAuthMode(authMode === "register" ? "login" : "register"); setError(""); }}>
              {authMode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
          <p className="vendor-storage-note">Account credentials are secured by the Savor API. Storefronts and menus are saved in the database.</p>
        </section>
      ) : user.role === "DELIVERY_AGENT" ? (
        <section className="vendor-panel create-store-panel">
          <div className="vendor-panel-heading">
            <span className="vendor-panel-icon">↗</span>
            <div><span className="eyebrow">DELIVERY PARTNER</span><h2>You&apos;re signed in as a delivery agent</h2></div>
          </div>
          <p className="vendor-panel-copy">Open your delivery workspace to view assigned orders and share your location while on the way.</p>
          <Link className="vendor-primary" href="/delivery">Open delivery dashboard <span>→</span></Link>
        </section>
      ) : !store ? (
        <section className="vendor-panel create-store-panel">
          <div className="vendor-panel-heading">
            <span className="vendor-panel-icon">✳</span>
            <div><span className="eyebrow">LET&apos;S GET YOU SET UP</span><h2>Create your store</h2></div>
          </div>
          <p className="vendor-panel-copy">Tell your neighborhood a little about your kitchen. You can add your menu as soon as your store is ready.</p>
          <form className="vendor-form" onSubmit={createStore}>
            <label>Store name<input required minLength={2} maxLength={50} value={storeName} onChange={(event) => setStoreName(event.target.value)} placeholder="e.g. Sunday Kitchen" /></label>
            <label>Short tagline<input required maxLength={70} value={tagline} onChange={(event) => setTagline(event.target.value)} placeholder="The little things, made from scratch" /></label>
            <label>Cuisine<select value={cuisine} onChange={(event) => setCuisine(event.target.value)}>{cuisines.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Store currency<StyledSelect ariaLabel="Store currency" value={storeCurrency} options={currencyOptions} onChange={setStoreCurrency} searchable searchPlaceholder="Search currencies" /></label>
            <label>Your neighborhood<input required value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Brooklyn, NY" /></label>
            <label className="vendor-field-wide">WhatsApp number <span className="optional-label">(optional · international format)</span><input type="tel" inputMode="tel" autoComplete="tel" pattern="\+[1-9][0-9]{7,14}" maxLength={16} value={whatsappNumber} onChange={(event) => setWhatsappNumber(event.target.value)} placeholder="+14155552671" /></label>
            <div className="vendor-location-entry vendor-field-wide">
              <button type="button" className="vendor-location-button" onClick={() => void setStoreLocation()} disabled={locationBusy}>
                {locationBusy ? "Getting location..." : storeCoordinates ? "✓ Location added" : "＋ Add map location"}
              </button>
              <span>Optional. Lets nearby customers find your store first.</span>
              {locationNotice && <span role="status">{locationNotice}</span>}
            </div>
            <label className="vendor-field-wide">About your kitchen<textarea required minLength={10} maxLength={350} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What do you make, and what makes your kitchen special?" /></label>
            <button className="vendor-primary vendor-field-wide" type="submit">Create my store <span>→</span></button>
          </form>
          <p className="vendor-storage-note">Your store is tied to your vendor account and saved in the Savor database.</p>
        </section>
      ) : (
        <div className="vendor-dashboard">
          <section className="vendor-store-card">
            <div className="store-card-top">
              <div className="store-avatar">{store.name.charAt(0).toUpperCase()}</div>
              <div className="store-card-title"><span className="eyebrow">YOUR STORE · {store.cuisine.toUpperCase()}</span><h2>{store.name}</h2><p>{store.tagline}</p></div>
              <span className={store.isOpen ? "store-status status-open" : "store-status status-closed"}><i />{store.isOpen ? "OPEN" : "CLOSED"}</span>
            </div>
            <div className="store-card-meta"><span>⌖ &nbsp;{store.location}</span><span>{store.products.length} menu {store.products.length === 1 ? "item" : "items"}</span></div>
            <p className="store-about">{store.description}</p>
            <div className="vendor-location-entry">
              <button type="button" className="vendor-location-button" onClick={() => void setStoreLocation()} disabled={locationBusy}>
                {locationBusy ? "Getting location..." : store.latitude !== null && store.longitude !== null ? "Update map location" : "＋ Add map location"}
              </button>
              <span>{store.latitude !== null && store.longitude !== null ? "Your store can be sorted by distance." : "Add your map location to help nearby customers find you."}</span>
              {locationNotice && <span role="status">{locationNotice}</span>}
            </div>
            <button
              className="store-toggle"
              onClick={() => void toggleStore()}
              aria-pressed={store.isOpen}
            >
              {store.isOpen ? "Pause orders" : "Open your store"}
              <span className={store.isOpen ? "toggle-switch toggle-on" : "toggle-switch"}><i /></span>
            </button>
            <Link className="vendor-dashboard-link" href="/vendor/dashboard">
              Open full store dashboard <span>↗</span>
            </Link>
          </section>

          <section className="vendor-delivery-setup" aria-labelledby="vendor-delivery-setup-title">
            <div className="vendor-delivery-setup-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> DELIVERY CONTROL CENTER</span>
                <h2 id="vendor-delivery-setup-title">Deliveries, <em>beautifully handled.</em></h2>
                <p>Build your courier team, assign a ready order, and keep customers in the loop.</p>
              </div>
              <div className="vendor-delivery-setup-count">
                <strong>{deliveryAgents.length}</strong>
                <span>{deliveryAgents.length === 1 ? "COURIER" : "COURIERS"}</span>
              </div>
            </div>
            <ol className="vendor-delivery-steps" aria-label="Delivery setup steps">
              <li className={deliveryAgents.length > 0 ? "is-complete" : "is-current"}>
                <span>{deliveryAgents.length > 0 ? "✓" : "01"}</span>
                <div><strong>Build your team</strong><small>Invite couriers to join Savor</small></div>
              </li>
              <li className={orders.some((order) => order.deliveryAgent) ? "is-complete" : deliveryAgents.length > 0 ? "is-current" : ""}>
                <span>{orders.some((order) => order.deliveryAgent) ? "✓" : "02"}</span>
                <div><strong>Assign an order</strong><small>Choose a courier when it&apos;s ready</small></div>
              </li>
              <li className={orders.some((order) => order.status === "OUT_FOR_DELIVERY") ? "is-current" : ""}>
                <span>03</span>
                <div><strong>Send it on its way</strong><small>Customers can track and confirm</small></div>
              </li>
            </ol>
            <div className="vendor-delivery-team-heading">
              <div><strong>Your couriers</strong><span>{deliveryAgentsUpdatedAt ? `Updated ${deliveryAgentsUpdatedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Checking your team"}</span></div>
              <div className="vendor-delivery-setup-actions">
                <Link href="/account">How couriers join <span>→</span></Link>
                <button type="button" onClick={() => void refreshDeliveryAgents()} disabled={deliveryAgentsLoading}>
                  <span className={deliveryAgentsLoading ? "vendor-refresh-icon is-spinning" : "vendor-refresh-icon"}>↻</span>
                  {deliveryAgentsLoading ? "Updating..." : "Refresh"}
                </button>
              </div>
            </div>
            {deliveryAgentsLoading && deliveryAgents.length === 0 ? (
              <div className="vendor-delivery-agents-loading" role="status"><i /><i /><i /><span>Finding your delivery team...</span></div>
            ) : deliveryAgents.length > 0 ? (
              <div className="vendor-delivery-agent-grid">
                {deliveryAgents.map((agent) => {
                  const activeDeliveries = orders.filter(
                    (order) => order.deliveryAgent?.id === agent.id && order.status === "OUT_FOR_DELIVERY"
                  ).length;
                  return (
                    <article className="vendor-delivery-agent-card" key={agent.id}>
                      <span className="vendor-delivery-agent-avatar">{agent.name.trim().charAt(0).toUpperCase()}</span>
                      <div className="vendor-delivery-agent-info">
                        <strong>{agent.name}</strong>
                        <span><i className={activeDeliveries > 0 ? "is-busy" : ""} />{activeDeliveries > 0 ? "On a delivery" : "Ready for an order"}</span>
                      </div>
                      <span className="vendor-delivery-agent-load">{activeDeliveries} active</span>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="vendor-delivery-empty">
                <span className="vendor-delivery-empty-icon">↗</span>
                <div><strong>Your courier crew starts here</strong><p>Share the sign-up link. Couriers can create a Savor account, then activate delivery access from their account page.</p></div>
                <Link href="/account">View sign-up steps <span>→</span></Link>
              </div>
            )}
          </section>

          <section className="orders-dashboard" aria-labelledby="orders-heading">
            <div className="orders-heading">
              <div>
                <span className="eyebrow">YOUR KITCHEN, IN REAL TIME</span>
                <h2 id="orders-heading">Orders &amp; prep board</h2>
              </div>
              <span className={liveConnected ? "live-indicator live-on" : "live-indicator"}>
                <i />{liveConnected ? "LIVE UPDATES" : "RECONNECTING"}
              </span>
            </div>
            <div className="order-metrics">
              <div><span>Active orders</span><strong>{activeOrderCount}</strong></div>
              <div><span>Need your attention</span><strong>{pendingOrderCount}</strong></div>
              <div><span>Total sales</span><strong>{money(totalRevenue)}</strong></div>
              <div><span>Menu items</span><strong>{store.products.length}</strong></div>
            </div>
            <div className="order-board-heading">
              <strong>Incoming orders</strong>
              <span>{orders.length} total</span>
            </div>
            {ordersLoading && orders.length === 0 ? (
              <div className="orders-empty">Checking for new orders...</div>
            ) : orders.length === 0 ? (
              <div className="orders-empty"><span>🥡</span><strong>No orders yet.</strong><p>New customer orders will show up here as soon as they come in.</p></div>
            ) : (
              <div className="order-board">
                {orders.map((order) => {
                  const nextStatus = allowedNextStatus[order.status];
                  return (
                    <article className="vendor-order-card" key={order.id}>
                      <div className="vendor-order-top">
                        <div>
                          <span className="vendor-order-id">ORDER {order.id.slice(-8).toUpperCase()}</span>
                          <h3>{order.customerName}</h3>
                          <span className="vendor-order-time">{new Date(order.createdAt).toLocaleString()}</span>
                        </div>
                        <span className={`order-status status-${order.status.toLowerCase().replaceAll("_", "-")}`}>
                          <i />{statusLabels[order.status]}
                        </span>
                      </div>
                      <div className="vendor-order-items">
                        {order.items.map((item) => (
                          <div key={item.id}>
                            <span><strong>{item.quantity}×</strong> {item.name}</span>
                            <span>{money(item.unitPrice * item.quantity)}</span>
                          </div>
                        ))}
                      </div>
                      <div className="vendor-order-bottom">
                        <span className="vendor-order-address">⌖ &nbsp;{order.deliveryAddress}</span>
                        <strong>{money(order.total)}</strong>
                      </div>
                      {(order.status === "READY" || order.status === "OUT_FOR_DELIVERY") && (
                        <div className="vendor-delivery-assignment">
                          <label htmlFor={`vendor-agent-${order.id}`}>Delivery agent</label>
                          {deliveryAgents.length > 0 ? (
                            <>
                              <select
                                id={`vendor-agent-${order.id}`}
                                value={selectedAgents[order.id] ?? order.deliveryAgent?.id ?? ""}
                                onChange={(event) => setSelectedAgents((current) => ({
                                  ...current,
                                  [order.id]: event.target.value
                                }))}
                              >
                                <option value="">Unassigned</option>
                                {deliveryAgents.map((agent) => (
                                  <option key={agent.id} value={agent.id}>{agent.name}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={updatingOrderId === order.id || (selectedAgents[order.id] ?? order.deliveryAgent?.id ?? "") === (order.deliveryAgent?.id ?? "")}
                                onClick={() => void assignDeliveryAgent(order)}
                              >
                                {updatingOrderId === order.id ? "Saving..." : order.deliveryAgent ? "Update agent" : "Assign agent"}
                              </button>
                            </>
                          ) : (
                            <span>No delivery agents yet. Invite an agent to activate delivery access.</span>
                          )}
                        </div>
                      )}
                      {order.deliveryAgent && (
                        <p className="vendor-assigned-agent">
                          Assigned to {order.deliveryAgent.name}
                          {order.deliveryAgent.deliveryLocationUpdatedAt
                            ? ` · location updated ${new Date(order.deliveryAgent.deliveryLocationUpdatedAt).toLocaleTimeString()}`
                            : ""}
                        </p>
                      )}
                      <OrderChat
                        orderId={order.id}
                        participantId={user.id}
                        participantRole="VENDOR"
                        otherParticipantName={order.customer.name}
                        unreadMessageCount={order.unreadMessageCount}
                        whatsappNumber={store.whatsappNumber ?? null}
                        storeName={store.name}
                      />
                      {nextStatus ? (
                        <div className="order-actions">
                          <button
                            className="advance-order-button"
                            disabled={updatingOrderId === order.id || (nextStatus === "OUT_FOR_DELIVERY" && !order.deliveryAgent)}
                            onClick={() => void updateOrderStatus(order, nextStatus)}
                          >
                            {updatingOrderId === order.id
                              ? "Saving..."
                              : nextStatus === "OUT_FOR_DELIVERY" && !order.deliveryAgent
                                ? "Assign an agent first"
                                : `Mark ${statusLabels[nextStatus]}`}
                            <span>→</span>
                          </button>
                          {["PENDING", "CONFIRMED", "PREPARING"].includes(order.status) && (
                            <button
                              className="cancel-order-button"
                              disabled={updatingOrderId === order.id}
                              onClick={() => void updateOrderStatus(order, "CANCELLED")}
                            >Cancel</button>
                          )}
                        </div>
                      ) : (
                        <div className="order-complete-note">
                          {order.status === "DELIVERED" ? "Order delivered successfully" : "Order was cancelled"}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={editingProductId ? "vendor-panel add-product-panel is-editing" : "vendor-panel add-product-panel"}>
            <div className="vendor-panel-heading">
              <span className="vendor-panel-icon">{editingProductId ? "✎" : "＋"}</span>
              <div><span className="eyebrow">{editingProductId ? "UPDATE YOUR MENU" : "YOUR CUSTOMERS ARE HUNGRY"}</span><h2>{editingProductId ? "Edit menu item" : "Add to your menu"}</h2></div>
            </div>
            {editingProductId && (
              <div className="vendor-edit-banner">
                <span>EDITING</span>
                <strong>{store.products.find((product) => product.id === editingProductId)?.name}</strong>
                <button type="button" onClick={resetProductForm}>Cancel</button>
              </div>
            )}
            <form id="vendor-product-form" className="vendor-form" onSubmit={saveProduct}>
              <label>Dish name<input required minLength={2} maxLength={60} value={productName} onChange={(event) => setProductName(event.target.value)} placeholder="e.g. Sunday roast bowl" /></label>
              <label>
                {productVariants.length ? `Starting price (${store?.currency ?? storeCurrency})` : `Price (${store?.currency ?? storeCurrency})`}
                <input
                  required={!productVariants.length}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={productVariants.length ? Math.min(...productVariants.map((variant) => Number(variant.price) || 0)) || "" : productPrice}
                  onChange={(event) => setProductPrice(event.target.value)}
                  placeholder="12.00"
                  readOnly={productVariants.length > 0}
                />
              </label>
              <label>Category<StyledSelect ariaLabel="Category" value={productCategory} options={categoryOptions} onChange={setProductCategory} searchable searchPlaceholder="Search categories" /></label>
              <VendorMenuSuggestions category={productCategory} onApply={applyMenuSuggestion} />
              <fieldset className="vendor-variant-editor vendor-field-wide">
                <legend>Sizes or portions <span className="optional-label">(optional)</span></legend>
                <p>Offer choices like quarter / half / whole chicken or different food quantities.</p>
                {productVariants.map((variant, index) => (
                  <div className="vendor-variant-row" key={variant.id ?? index}>
                    <label>
                      Size or portion
                      <input
                        required
                        minLength={2}
                        maxLength={40}
                        value={variant.name}
                        onChange={(event) => setProductVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, name: event.target.value } : item
                        ))}
                        placeholder="e.g. Half chicken"
                      />
                    </label>
                    <label>
                      Price ({store?.currency ?? storeCurrency})
                      <input
                        required
                        type="number"
                        min="0.01"
                        max="10000"
                        step="0.01"
                        value={variant.price}
                        onChange={(event) => setProductVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, price: event.target.value } : item
                        ))}
                        placeholder="12.00"
                      />
                    </label>
                    <button
                      className="vendor-variant-remove"
                      type="button"
                      onClick={() => setProductVariants((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      aria-label={`Remove size or portion ${index + 1}`}
                    >×</button>
                  </div>
                ))}
                <button
                  className="vendor-variant-add"
                  type="button"
                  disabled={productVariants.length >= 20}
                  onClick={() => setProductVariants((current) => [...current, { name: "", price: "" }])}
                >+ Add size or portion</button>
              </fieldset>
              <label>Photo URL <span className="optional-label">optional</span><input type="url" value={productImage} onChange={(event) => setProductImage(event.target.value)} placeholder="https://..." /></label>
              <label className="vendor-field-wide">Upload food photo<input key={imageInputKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => selectProductImage(event.target.files?.[0])} /></label>
              <span className="vendor-image-hint vendor-field-wide">{productImageFile ? `Selected: ${productImageFile.name}` : "JPEG, PNG, or WebP · up to 5 MB. Uploaded photo replaces the image URL."}</span>
              {(productImageFile || productImage || (editingProductId && store.products.some((product) => product.id === editingProductId))) && (
                <div className="vendor-image-preview vendor-field-wide">
                  <span>{productImageFile ? "NEW PHOTO SELECTED" : "CURRENT PHOTO"}</span>
                  {productImageFile
                    ? <img src={productImagePreview} alt={`Preview of ${productImageFile.name}`} />
                    : <div style={{ backgroundImage: `url("${productImageUrl(productImage || store.products.find((product) => product.id === editingProductId)?.image || "")}")` }} />}
                </div>
              )}
              <label className="vendor-field-wide">Description<input required minLength={5} maxLength={120} value={productDescription} onChange={(event) => setProductDescription(event.target.value)} placeholder="A little about what's in this dish" /></label>
              <button className={editingProductId ? "vendor-primary vendor-field-wide vendor-save-edit" : "vendor-primary vendor-field-wide"} type="submit" disabled={savingProduct}>{savingProduct ? "Saving item..." : editingProductId ? "Save changes" : "Add dish to my store"} <span>{savingProduct ? "…" : "→"}</span></button>
            </form>
            {saved && <p className="vendor-saved" role="status">Changes saved — your storefront is up to date.</p>}
          </section>

          <section className="vendor-menu-panel">
            <div className="vendor-menu-heading"><div><span className="eyebrow">LIVE ON THE MARKETPLACE</span><h2>Your menu <span>({store.products.length})</span></h2></div><Link href="/">View store <span>↗</span></Link></div>
            {store.products.length ? (
              <div className="vendor-product-list">
                {store.products.map((product) => (
                  <article className="vendor-product" key={product.id}>
                    <div className="vendor-product-image" style={{ backgroundImage: `url("${productImageUrl(product.image)}")` }} />
                    <div className="vendor-product-info"><strong>{product.name}</strong><span>{product.category} · {product.variants?.length ? `From ${money(product.price)} · ${product.variants.length} sizes` : money(product.price)}</span><p>{product.description}</p></div>
                    <button className="edit-product" onClick={() => editProduct(product)} aria-label={`Edit ${product.name}`} title="Edit dish">Edit</button>
                    <button className="remove-product" onClick={() => removeProduct(product.id)} aria-label={`Remove ${product.name}`} title="Remove dish">×</button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="vendor-empty-menu"><span>🍽️</span><strong>Your menu is a blank plate.</strong><p>Add your first dish above and it can show up in the marketplace.</p></div>
            )}
          </section>
          <p className="vendor-storage-note">This demo saves your store on this device only. Add an API and database for accounts, shared listings, and real orders.</p>
        </div>
      )}
      <footer className="vendor-footer"><span>Made with care in Brooklyn, NY.</span><Link href="/">Back to Savor</Link></footer>
    </main>
  );
}
