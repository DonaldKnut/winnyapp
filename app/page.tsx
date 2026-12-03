"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ApiError, apiRequest } from "@/lib/api";
import { parseSavedCart, serializeSavedCart, type Cart } from "@/lib/cart-storage";
import { getCurrentCoordinates, type Coordinates } from "@/lib/geolocation";
import { productImageUrl } from "@/lib/product-image";
import {
  productCartItems,
  type VendorProductVariant,
  type VendorStore,
  type VendorStoreReview
} from "@/lib/vendor-store";
import { formatCurrency } from "@/lib/store-currency";
import { productCategories } from "@/lib/product-categories";
import PromoCarousel from "@/app/components/promo-carousel";
import { useToast } from "@/app/components/toast-provider";
import { marketplaceSearchSchema } from "@/lib/validation";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, House, Leaf, ShoppingBag, Sparkles } from "lucide-react";

const categories = ["All", ...productCategories];
const subscribeToHydration = () => () => {};
const getClientReadySnapshot = () => true;
const getServerReadySnapshot = () => false;
const heroSlides = [
  {
    eyebrow: "YOUR NEIGHBORHOOD KITCHEN",
    firstLine: "Eating well",
    secondLine: "should feel",
    emphasis: "this good.",
    description: "Seasonal, feel-good food made from scratch and brought to your door. A little more joy in every meal.",
    image: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=90",
    imageAlt: "A colorful bowl of fresh seasonal food",
    featuredDish: "Fresh, feel-good bowls",
    note: "A LITTLE · DELICIOUS · GOES A LONG WAY"
  },
  {
    eyebrow: "GOOD FOOD, MADE CLOSE",
    firstLine: "Meet your",
    secondLine: "new favorite",
    emphasis: "kitchen.",
    description: "Discover independent neighborhood cooks serving thoughtful food, one lovely meal at a time.",
    image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=90",
    imageAlt: "A table set with food made by a neighborhood kitchen",
    featuredDish: "Good food, made close",
    note: "LOCAL · FRESH · MADE WITH CARE"
  },
  {
    eyebrow: "A LITTLE JOY, DELIVERED",
    firstLine: "Make room",
    secondLine: "for something",
    emphasis: "delicious.",
    description: "From market-fresh bowls to comfort-food favorites, there’s always something good on the table.",
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=90",
    imageAlt: "A bright plate of greens and fresh vegetables",
    featuredDish: "A little joy, delivered",
    note: "FRESHLY MADE · NEVER BORING"
  }
];
type Dish = {
  id: number | string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  tag: string;
  productId?: string;
  variantId?: string;
  variantName?: string;
  variants?: VendorProductVariant[];
  storeName?: string;
  storeId?: string;
  currency?: string;
  whatsappNumber?: string | null;
  reviews?: VendorStoreReview[];
  reviewCount?: number;
  distanceMiles?: number | null;
};

type DishVariantDropdownProps = {
  dishId: Dish["id"];
  dishName: string;
  variants: VendorProductVariant[];
  selectedVariant: VendorProductVariant;
  currency: string;
  onChange: (variantId: string) => void;
};

function DishVariantDropdown({
  dishId,
  dishName,
  variants,
  selectedVariant,
  currency,
  onChange
}: DishVariantDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const triggerId = `dish-variant-trigger-${dishId}`;
  const menuId = `dish-variant-menu-${dishId}`;

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  function moveOptionFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;
    event.preventDefault();
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? options.length - 1
        : (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    options[nextIndex]?.focus();
  }

  return (
    <div
      className={`dish-option-select${open ? " is-open" : ""}`}
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <span className="dish-option-label">Choose size or portion</span>
      <button
        className="dish-option-trigger"
        id={triggerId}
        type="button"
        ref={triggerRef}
        aria-label={`Choose a size or portion for ${dishName}`}
        aria-haspopup="listbox"
        aria-controls={menuId}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
            window.requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus());
          }
        }}
      >
        <span className="dish-option-trigger-copy">
          <strong>{selectedVariant.name}</strong>
          <span>{formatCurrency(selectedVariant.price, currency)}</span>
        </span>
        <ChevronDown aria-hidden="true" size={17} />
      </button>
      {open && (
        <div className="dish-option-menu" id={menuId}>
          <div className="dish-option-menu-heading">
            <strong>Pick your portion</strong>
            <span>{variants.length} {variants.length === 1 ? "option" : "options"}</span>
          </div>
          <div
            className="dish-option-list"
            role="listbox"
            aria-label={`Available sizes or portions for ${dishName}`}
            onKeyDown={moveOptionFocus}
          >
            {variants.map((variant) => {
              const isSelected = variant.id === selectedVariant.id;
              return (
                <button
                  className={`dish-option-choice${isSelected ? " is-selected" : ""}`}
                  key={variant.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(variant.id);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <span className="dish-option-choice-name">{variant.name}</span>
                  <span className="dish-option-choice-price">{formatCurrency(variant.price, currency)}</span>
                  {isSelected && <Check className="dish-option-choice-check" aria-hidden="true" size={16} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const dishes: Dish[] = [
  {
    id: 1,
    name: "Crispy chicken bowl",
    description: "Golden chicken, avocado, pickled cabbage & herby ranch",
    price: 14.5,
    category: "Bowls",
    image:
      "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85",
    tag: "BESTSELLER"
  },
  {
    id: 2,
    name: "The big green bowl",
    description: "Market greens, quinoa, cucumber & lemon tahini",
    price: 12,
    category: "Salads",
    image:
      "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85",
    tag: "PLANT POWER"
  },
  {
    id: 3,
    name: "Double smash burger",
    description: "Two beef patties, melty cheddar, secret house sauce",
    price: 16,
    category: "Burgers",
    image:
      "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85",
    tag: "A HOUSE FAVE"
  },
  {
    id: 4,
    name: "Burrata garden pizza",
    description: "Slow tomato, creamy burrata, basil & olive oil",
    price: 18,
    category: "Pizza",
    image:
      "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=900&q=85",
    tag: ""
  },
  {
    id: 5,
    name: "Miso-glazed salmon",
    description: "Sticky rice, edamame, sesame & a little chilli crunch",
    price: 17.5,
    category: "Bowls",
    image:
      "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=900&q=85",
    tag: "HIGH PROTEIN"
  },
  {
    id: 6,
    name: "Strawberry cloud cake",
    description: "Vanilla sponge, whipped cream & fresh strawberries",
    price: 8,
    category: "Desserts",
    image:
      "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=85",
    tag: "A SWEET THING"
  }
];

type SignedInAccount = {
  id: string;
  name: string;
  email: string;
  role: "CUSTOMER" | "VENDOR" | "DELIVERY_AGENT";
};

export default function Home() {
  const { notify } = useToast();
  const [category, setCategory] = useState("All");
  const [heroIndex, setHeroIndex] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const clientReady = useSyncExternalStore(
    subscribeToHydration,
    getClientReadySnapshot,
    getServerReadySnapshot
  );
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Cart>({});
  const [cartRestored, setCartRestored] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartSaveMessage, setCartSaveMessage] = useState("");
  const [vendorStores, setVendorStores] = useState<VendorStore[]>([]);
  const [knownVendorDishes, setKnownVendorDishes] = useState<Record<string, Dish>>({});
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [vendorStoreError, setVendorStoreError] = useState("");
  const [account, setAccount] = useState<SignedInAccount | null>(null);
  const [accountChecked, setAccountChecked] = useState(false);
  const [customerCoordinates, setCustomerCoordinates] = useState<Coordinates | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroSlides.length);
    }, 7200);
    function stopOnScroll() {
      window.clearInterval(timer);
    }
    window.addEventListener("scroll", stopOnScroll, { once: true, passive: true });
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("scroll", stopOnScroll);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!cartOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setCartOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cartOpen]);

  useEffect(() => {
    let active = true;
    const query = customerCoordinates
      ? `?latitude=${customerCoordinates.latitude}&longitude=${customerCoordinates.longitude}`
      : "";
    async function refreshStores() {
      try {
        const stores = await apiRequest<VendorStore[]>(`/stores${query}`);
        if (active) {
          setVendorStores(stores);
          setKnownVendorDishes((current) => ({
            ...current,
            ...Object.fromEntries(stores.flatMap((store) =>
              store.products.flatMap((product) =>
                productCartItems(product).map((item) => [
                  item.id,
                  {
                    ...item,
                    tag: "LOCAL KITCHEN",
                    storeName: store.name,
                    storeId: store.id,
                    currency: store.currency,
                    whatsappNumber: store.whatsappNumber,
                    reviews: store.reviews,
                    reviewCount: store._count?.reviews ?? 0
                  } satisfies Dish
                ])
              )
            ))
          }));
          setVendorStoreError("");
        }
      } catch (cause) {
        if (active) {
          setVendorStoreError(cause instanceof Error
            ? cause.message
            : "Neighborhood kitchens are temporarily unavailable.");
        }
      }
    }
    void refreshStores();
    const refreshInterval = window.setInterval(() => { void refreshStores(); }, 20_000);
    return () => {
      active = false;
      window.clearInterval(refreshInterval);
    };
  }, [customerCoordinates]);

  useEffect(() => {
    let restoredCart: Cart | undefined;
    let restoredDishes: Record<string, Dish> = {};
    try {
      const savedCart = localStorage.getItem("savor-cart");
      if (savedCart) {
        const parsed = parseSavedCart(savedCart);
        if (parsed) {
          restoredCart = parsed.cart;
          restoredDishes = parsed.dishes;
        }
      }
    } catch (cause) {
      console.error("Could not restore the shopping bag.", cause);
    }
    const restoreTimer = window.setTimeout(() => {
      if (restoredCart) setCart((current) => Object.keys(current).length ? { ...restoredCart, ...current } : restoredCart);
      if (Object.keys(restoredDishes).length) setKnownVendorDishes((current) => ({ ...restoredDishes, ...current }));
      setCartRestored(true);
    }, 0);
    return () => window.clearTimeout(restoreTimer);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    const openCartTimer = window.setTimeout(() => setCartOpen(true), 0);
    return () => window.clearTimeout(openCartTimer);
  }, []);

  useEffect(() => {
    if (!cartRestored) return;
    try {
      const savedDishes = [...dishes, ...Object.values(knownVendorDishes)]
        .filter((dish) => cart[String(dish.id)]);
      localStorage.setItem("savor-cart", serializeSavedCart(cart, savedDishes));
    } catch (cause) {
      console.error("Could not save the shopping bag for checkout.", cause);
    }
  }, [cart, cartRestored, knownVendorDishes]);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: SignedInAccount }>("/auth/me")
      .then(({ user }) => {
        if (active) {
          setAccount(user);
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (!(cause instanceof ApiError && cause.status === 401)) {
          console.error("Could not check the signed-in account.", cause);
        }
      })
      .finally(() => { if (active) setAccountChecked(true); });
    return () => { active = false; };
  }, []);

  const marketplaceDishes = useMemo(() => {
    const vendorDishes: Dish[] = vendorStores.flatMap((store) =>
      store.products.map((product) => ({
        id: product.id,
        name: product.name,
        description: product.description,
        price: product.price,
        category: product.category,
        image: product.image,
        productId: product.id,
        variants: product.variants,
        tag: "LOCAL KITCHEN",
        storeName: store.name,
        storeId: store.id,
        currency: store.currency,
        whatsappNumber: store.whatsappNumber,
        reviews: store.reviews,
        reviewCount: store._count?.reviews ?? 0,
        distanceMiles: store.distanceMiles
      }))
    );
    return [...vendorDishes, ...dishes];
  }, [vendorStores]);

  async function findNearbyKitchens() {
    setLocationBusy(true);
    setLocationMessage("");
    try {
      setCustomerCoordinates(await getCurrentCoordinates());
      setLocationMessage("Nearby open kitchens are now shown first.");
    } catch (cause) {
      setLocationMessage(cause instanceof Error ? cause.message : "Could not determine your location.");
    } finally {
      setLocationBusy(false);
    }
  }

  const filteredDishes = useMemo(() => {
    const search = query.trim().toLowerCase();
    return marketplaceDishes.filter((dish) => {
      const matchesCategory = category === "All" || dish.category === category;
      const matchesSearch =
        !search ||
        dish.name.toLowerCase().includes(search) ||
        dish.description.toLowerCase().includes(search);
      return matchesCategory && matchesSearch;
    });
  }, [category, marketplaceDishes, query]);

  const cartCatalog = new Map(
    [...dishes, ...Object.values(knownVendorDishes)].map((dish) => [dish.id, dish])
  );
  const cartItems = [...cartCatalog.values()].filter((dish) => cart[dish.id]);
  const count = Object.values(cart).reduce((total, quantity) => total + quantity, 0);
  const cartCurrencyTotals = [...cartItems.reduce((totals, dish) => {
    const currency = dish.currency ?? "USD";
    const current = totals.get(currency) ?? { subtotal: 0, stores: new Set<string>() };
    current.subtotal += dish.price * cart[dish.id];
    if (dish.storeId) current.stores.add(dish.storeId);
    totals.set(currency, current);
    return totals;
  }, new Map<string, { subtotal: number; stores: Set<string> }>())].map(([currency, total]) => ({
    currency,
    subtotal: total.subtotal,
    deliveryFee: total.stores.size * 3.5,
    total: total.subtotal + total.stores.size * 3.5
  }));
  const orderableItems = cartItems.filter((dish) => dish.storeId);
  const unavailableCartItems = orderableItems.filter(
    (dish) => !vendorStores.some((store) => {
      if (store.id !== dish.storeId) return false;
      const product = store.products.find((item) => item.id === (dish.productId ?? dish.id));
      return Boolean(
        product &&
        (!dish.variantId || product.variants?.some((variant) => variant.id === dish.variantId))
      );
    })
  );
  const canPlaceOrder =
    orderableItems.length > 0 &&
    orderableItems.length === cartItems.length &&
    unavailableCartItems.length === 0 &&
    cartCurrencyTotals.length <= 1;

  function updateCart(id: number | string, amount: number) {
    setCartSaveMessage("");
    if (amount > 0) setCartOpen(true);
    setCart((current) => {
      const next = { ...current, [id]: (current[id] ?? 0) + amount };
      if (next[id] <= 0) delete next[id];
      return next;
    });
  }

  function addDishToCart(dish: Dish) {
    const variant = dish.variants?.find(
      (item) => item.id === selectedVariants[String(dish.id)]
    ) ?? dish.variants?.[0];
    if (dish.variants?.length && !variant) {
      notify("Choose an available size or portion before adding this dish.", "error");
      return;
    }
    updateCart(
      variant
        ? `${dish.id}::${variant.id}`
        : dish.id,
      1
    );
    notify(`${dish.name} added to your bag.`, "success");
  }

  function saveCartForLater() {
    try {
      localStorage.setItem("savor-cart", serializeSavedCart(cart, cartItems));
      setCartSaveMessage("Your bag is saved on this browser. Come back anytime to check out.");
      notify("Your bag is saved in this browser.", "success");
    } catch (cause) {
      console.error("Could not save your bag for later.", cause);
      const message = "Your bag could not be saved. Check your browser storage settings and try again.";
      setCartSaveMessage(message);
      notify(message, "error");
    }
  }

  return (
    <main className="home-page">
      <div className="topline">
        <span>GOOD FOOD, GOOD MOOD.</span>
        <span>Free delivery on your first order over $25 <span className="topline-star">✳</span></span>
        <span className="topline-location">{customerCoordinates ? "NEAR YOU" : "Brooklyn, NY"} <span aria-hidden="true">⌄</span></span>
      </div>

      <header className="header">
        <Link className="wordmark" href="/" aria-label="Savor home">
          savor<span className="wordmark-dot">.</span>
        </Link>
        <nav className={`nav-links${mobileMenuOpen ? " is-open" : ""}`} id="mobile-primary-navigation" aria-label="Main navigation">
          <a className="nav-current" href="#menu" onClick={() => setMobileMenuOpen(false)}>Order</a>
          <Link href="/fitness-guide" onClick={() => setMobileMenuOpen(false)}>Food guide</Link>
          <Link href="/story" onClick={() => setMobileMenuOpen(false)}>Our story</Link>
          <Link href="/contact" onClick={() => setMobileMenuOpen(false)}>Contact</Link>
          <div className="mobile-nav-extras">
            <Link href={account?.role === "VENDOR" ? "/vendor/dashboard" : "/vendor"} onClick={() => setMobileMenuOpen(false)}>
              {account?.role === "VENDOR" ? "Open your dashboard" : "Open a store"} <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/account" onClick={() => setMobileMenuOpen(false)}>
              {account ? account.name : accountChecked ? "Sign in" : "Account"}
            </Link>
          </div>
        </nav>
        <div className="header-actions">
          <Link
            className="vendor-nav-link"
            href={account?.role === "VENDOR" ? "/vendor/dashboard" : "/vendor"}
          >
            {account?.role === "VENDOR" ? "Dashboard" : "Open a store"} <span>↗</span>
          </Link>
          <Link
            className="customer-nav-link"
            href="/account"
            title={account?.name}
            aria-label={account ? `Account for ${account.name}` : "Sign in"}
          >
            {account ? account.name : accountChecked ? "Sign in" : "Account"}
          </Link>
          <button className="bag-button" type="button" onClick={() => setCartOpen(true)} aria-label={`Open your bag, ${count} items`} aria-controls="marketplace-bag-drawer" aria-expanded={cartOpen}>
            <span className="bag-icon" aria-hidden="true">♧</span>
            <span>Your bag</span>
            <span className="bag-count">{count}</span>
          </button>
          <button
            className="mobile-menu-toggle"
            type="button"
            aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
            aria-controls="mobile-primary-navigation"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <span className="hamburger-glyph" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </button>
        </div>
      </header>

      <section className="hero hero-modern" id="about">
        <div className="hero-copy hero-modern-copy" key={heroIndex}>
          <div className="eyebrow"><span className="eyebrow-line" /> {heroSlides[heroIndex].eyebrow}</div>
          <h1>{heroSlides[heroIndex].firstLine}<br />{heroSlides[heroIndex].secondLine} <em>{heroSlides[heroIndex].emphasis}</em></h1>
          <p>{heroSlides[heroIndex].description}</p>
          <a href="#menu" className="hero-cta">Find your new favorite <span aria-hidden="true">↗</span></a>
          <div className="social-proof hero-modern-proof">
            <div className="avatar-row" aria-hidden="true">
              <span>J</span><span>M</span><span>A</span><span>K</span>
            </div>
            <span><strong>4.9 out of 5</strong><br />from 2,000+ happy neighbors</span>
          </div>
        </div>
        <div className="hero-showcase" aria-label="Featured neighborhood food">
          <div className="hero-showcase-frame" key={heroIndex} role="group" aria-roledescription="slide" aria-label={`${heroIndex + 1} of ${heroSlides.length}: ${heroSlides[heroIndex].eyebrow}`}>
            <div className="hero-showcase-image" style={{ backgroundImage: `url("${heroSlides[heroIndex].image}")` }} role="img" aria-label={heroSlides[heroIndex].imageAlt} />
            <div className="hero-showcase-shade" />
            <div className="hero-showcase-badge"><Sparkles size={14} /> GOOD FOOD, GOOD MOOD</div>
            <div className="hero-showcase-caption">
              <span>{heroSlides[heroIndex].eyebrow}</span>
              <strong>{heroSlides[heroIndex].featuredDish}</strong>
              <span className="hero-showcase-note"><Leaf size={13} /> {heroSlides[heroIndex].note}</span>
            </div>
            <div className="hero-showcase-controls" role="group" aria-label="Featured image controls">
              <button type="button" onClick={() => setHeroIndex((current) => (current - 1 + heroSlides.length) % heroSlides.length)} aria-label="Previous featured image"><ArrowLeft size={17} /></button>
              <span>{String(heroIndex + 1).padStart(2, "0")} <i /> {String(heroSlides.length).padStart(2, "0")}</span>
              <button type="button" onClick={() => setHeroIndex((current) => (current + 1) % heroSlides.length)} aria-label="Next featured image"><ArrowRight size={17} /></button>
            </div>
          </div>
          <div className="hero-showcase-thumbnails" role="group" aria-label="Choose a featured image">
            {heroSlides.map((slide, index) => (
              <button
                className={`hero-showcase-thumbnail${index === heroIndex ? " is-active" : ""}`}
                key={slide.eyebrow}
                type="button"
                aria-label={`Show image ${index + 1}: ${slide.featuredDish}`}
                aria-pressed={index === heroIndex}
                onClick={() => setHeroIndex(index)}
              >
                <span className="hero-thumbnail-image" style={{ backgroundImage: `url("${slide.image}")` }} />
                <span className="hero-thumbnail-index">{String(index + 1).padStart(2, "0")}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="menu-section" id="menu">
        <div className="menu-heading">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> THE GOOD STUFF</div>
            <h2>Made for your <em>kind of hungry.</em></h2>
          </div>
          <p>Good ingredients, no shortcuts.<br />Just really, really good food.</p>
        </div>

        <div className="menu-controls">
          <div className="category-tabs" aria-label="Filter dishes by category">
            {categories.map((item) => (
              <button
                key={item}
                className={category === item ? "category-tab selected" : "category-tab"}
                onClick={() => setCategory(item)}
                aria-pressed={category === item}
              >
                {item}
              </button>
            ))}
          </div>
          <label className="search-field">
            <span aria-hidden="true">⌕</span>
            <input
              value={query}
              maxLength={80}
              onChange={(event) => {
                const parsed = marketplaceSearchSchema.safeParse(event.target.value);
                if (!parsed.success) {
                  notify(parsed.error.issues[0]?.message ?? "Search is too long.", "error");
                  return;
                }
                setQuery(parsed.data);
              }}
              placeholder="What sounds good?"
              aria-label="Search dishes"
            />
          </label>
        </div>

        <div className="marketplace-location">
          <div>
            <strong>{customerCoordinates ? "Nearby kitchens" : "Looking for something close by?"}</strong>
            <span>{locationMessage || (customerCoordinates
              ? "Open stores are sorted by distance from your location."
              : "Share your location to see the nearest open vendor stores first.")}</span>
          </div>
          <button type="button" onClick={() => void findNearbyKitchens()} disabled={locationBusy}>
            {locationBusy ? "Finding you..." : customerCoordinates ? "Refresh location" : "Find nearby stores"} <span>↗</span>
          </button>
        </div>
        {vendorStoreError && <p className="vendor-marketplace-note" role="status">{vendorStoreError}</p>}
        {vendorStores.length > 0 && (
          <div className="storefront-notice">
            <span className="storefront-notice-icon">✳</span>
            <span><strong>{vendorStores.length} neighborhood {vendorStores.length === 1 ? "kitchen is" : "kitchens are"} open.</strong> {customerCoordinates ? "Closest kitchens are listed first." : "Closed kitchens are hidden; discover fresh food from local vendors."}</span>
            <span className="storefront-open"><i /> OPEN</span>
          </div>
        )}
        {vendorStores.length === 0 && !vendorStoreError && (
          <div className="storefront-notice">
            <span className="storefront-notice-icon">✳</span>
            <span><strong>No vendor kitchens are open right now.</strong> Check back soon for new neighborhood menus.</span>
          </div>
        )}
        {filteredDishes.length ? (
          <div className="dish-grid">
            {filteredDishes.map((dish) => {
              const whatsappDigits = dish.whatsappNumber?.replace(/\D/g, "");
              const selectedVariant = dish.variants?.find(
                (variant) => variant.id === selectedVariants[String(dish.id)]
              ) ?? dish.variants?.[0];
              return (
                <article className="dish-card" key={dish.id}>
                  <div
                    className="dish-image"
                    style={{ backgroundImage: `url("${productImageUrl(dish.image)}")` }}
                    role="img"
                    aria-label={dish.name}
                  >
                    {dish.tag && <span className="dish-tag">{dish.tag}</span>}
                    <button
                      className="quick-add"
                      onClick={() => addDishToCart(dish)}
                      aria-label={`Add ${dish.name}${selectedVariant ? `, ${selectedVariant.name}` : ""} to your bag`}
                    >+</button>
                  </div>
                  <div className="dish-details">
                    <div className="dish-title-row">
                      <h3>{dish.name}</h3>
                      <span className="dish-price">{formatCurrency(selectedVariant?.price ?? dish.price, dish.currency ?? "USD")}</span>
                    </div>
                    {dish.storeName && (
                      <span className="dish-store-name">
                        From {dish.storeName}
                        {dish.distanceMiles !== undefined && dish.distanceMiles !== null
                          ? ` · ${dish.distanceMiles} mi away`
                          : ""}
                      </span>
                    )}
                    <p>{dish.description}</p>
                    {selectedVariant && dish.variants && dish.variants.length > 0 && (
                      <DishVariantDropdown
                        dishId={dish.id}
                        dishName={dish.name}
                        variants={dish.variants}
                        selectedVariant={selectedVariant}
                        currency={dish.currency ?? "USD"}
                        onChange={(variantId) => setSelectedVariants((current) => ({
                          ...current,
                          [String(dish.id)]: variantId
                        }))}
                      />
                    )}
                    {dish.storeName && (
                      <div className="dish-review-summary">
                        <strong>
                          {dish.reviewCount
                            ? `${dish.reviewCount} ${dish.reviewCount === 1 ? "review" : "reviews"}`
                            : "No reviews yet"}
                        </strong>
                        {dish.reviews?.map((review) => (
                          <p key={review.id}>
                            <span aria-label={`${review.rating} out of 5 stars`}>
                              {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                            </span>
                            <span>{review.customer.name}: {review.comment}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    {whatsappDigits && (
                      <a
                        className="dish-whatsapp-link"
                        href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Hi ${dish.storeName}, I'm interested in ${dish.name}.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        WhatsApp vendor <span aria-hidden="true">↗</span>
                      </a>
                    )}
                    <button className="add-link" onClick={() => addDishToCart(dish)}>
                      <span>+</span> Add to bag
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="no-results">
            <span aria-hidden="true">🥑</span>
            <h3>Nothing on the menu by that name.</h3>
            <p>Try another search or take a look at all the good stuff.</p>
            <button onClick={() => { setCategory("All"); setQuery(""); }}>See everything</button>
          </div>
        )}
      </section>

      <section className="home-editorial-ad">
        <PromoCarousel
          label="A taste of Savor"
          slides={[
            {
              eyebrow: "SMALL KITCHENS, BIG HEART",
              title: "Meet the neighbors behind your next meal.",
              description: "Discover local food makers, thoughtful menus, and the stories behind what’s cooking.",
              image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=85",
              href: "/story",
              action: "Get to know Savor"
            },
            {
              eyebrow: "A LITTLE MORE FOOD CLARITY",
              title: "Explore a plate from a new angle.",
              description: "Our friendly food guide brings nutrition details into focus, without the fuss.",
              image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=85",
              href: "/fitness-guide",
              action: "Try the food guide"
            }
          ]}
        />
      </section>

      <section className="fitness-promo" aria-labelledby="fitness-promo-title">
        <div className="fitness-promo-copy">
          <span className="fitness-promo-kicker"><i /> INTRODUCING SAVOR AI</span>
          <h2 id="fitness-promo-title">Curious what&apos;s<br />on your <em>plate?</em></h2>
          <p>Snap a meal or scan a barcode. Get a quick look at calories and nutrients with our AI food scanner.</p>
          <Link className="fitness-promo-cta" href="/fitness-guide">
            Explore the food scanner
            <span aria-hidden="true">↗</span>
          </Link>
          <span className="fitness-promo-footnote">A handy estimate, not medical advice.</span>
        </div>
        <div className="fitness-promo-visual" aria-hidden="true">
          <div className="fitness-promo-orbit fitness-promo-orbit-one" />
          <div className="fitness-promo-orbit fitness-promo-orbit-two" />
          <div className="fitness-promo-scan-card">
            <div className="fitness-promo-scan-image" />
            <span className="fitness-promo-scan-tag"><i /> AI FOOD SCAN</span>
            <span className="fitness-promo-scan-line" />
            <div className="fitness-promo-result">
              <span>YOUR PLATE, DECODED</span>
              <strong>Fresh &amp; balanced</strong>
              <div><b>520</b><small>CALORIES</small><i /><b>28g</b><small>PROTEIN</small></div>
            </div>
          </div>
          <div className="fitness-promo-float fitness-promo-float-photo"><span>✦</span> PHOTO SCAN</div>
          <div className="fitness-promo-float fitness-promo-float-barcode"><span>▥</span> BARCODE LOOKUP</div>
          <span className="fitness-promo-spark fitness-promo-spark-one">✳</span>
          <span className="fitness-promo-spark fitness-promo-spark-two">✦</span>
        </div>
      </section>

      <footer id="footer">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <span>Made with care in Brooklyn, NY.</span>
        <span className="home-footer-links"><Link href="/story">Our story</Link><Link href="/contact">Contact</Link><span>© 2026 Savor Kitchen</span></span>
      </footer>

      {clientReady && createPortal(
        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
          <Link className="mobile-bottom-nav-link is-current" href="#menu" aria-current="page">
            <House size={18} />
            <span>Order</span>
          </Link>
          <Link className="mobile-bottom-nav-link" href="/fitness-guide">
            <Sparkles size={18} />
            <span>Guide</span>
          </Link>
          <Link className="mobile-bottom-nav-link" href="/story">
            <BookOpen size={18} />
            <span>Story</span>
          </Link>
          <button className="mobile-bottom-nav-link" type="button" onClick={() => setCartOpen(true)} aria-label={`Open your bag from quick navigation, ${count} items`}>
            <span className="mobile-bottom-bag-icon"><ShoppingBag size={18} /><i>{count}</i></span>
            <span>Bag</span>
          </button>
        </nav>,
        document.body
      )}

      {cartOpen && createPortal(
        <div className="drawer-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCartOpen(false);
        }}>
          <section className="cart-drawer" id="marketplace-bag-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title">
            <div className="drawer-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-line" /> YOUR GOOD STUFF</div>
                <h2 id="cart-title">Your bag <span>({count})</span></h2>
              </div>
              <button className="drawer-close" onClick={() => setCartOpen(false)} aria-label="Close your bag">×</button>
            </div>
            {cartItems.length ? (
              <>
                <div className="cart-lines">
                  {cartItems.map((dish) => (
                    <div className="cart-line" key={dish.id}>
                      <div className="cart-thumb" style={{ backgroundImage: `url("${productImageUrl(dish.image)}")` }} />
                      <div className="cart-line-copy">
                        <strong>{dish.name}</strong>
                        {dish.variantName && <span>{dish.variantName}</span>}
                        <span>{formatCurrency(dish.price, dish.currency ?? "USD")}</span>
                        {unavailableCartItems.some((item) => item.id === dish.id) && (
                          <span className="unavailable-cart-note">Unavailable · remove to continue</span>
                        )}
                      </div>
                      <div className="quantity-stepper">
                        <button onClick={() => updateCart(dish.id, -1)} aria-label={`Remove one ${dish.name}`}>−</button>
                        <span>{cart[dish.id]}</span>
                        <button onClick={() => updateCart(dish.id, 1)} aria-label={`Add one ${dish.name}`}>+</button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="cart-summary">
                  {cartCurrencyTotals.map((total) => (
                    <div className="cart-currency-summary" key={total.currency}>
                      <div><span>{cartCurrencyTotals.length > 1 ? `${total.currency} subtotal` : "Subtotal"}</span><span>{formatCurrency(total.subtotal, total.currency)}</span></div>
                      {total.deliveryFee > 0 && <div><span>Delivery</span><span>{formatCurrency(total.deliveryFee, total.currency)}</span></div>}
                      <div className="cart-currency-total"><strong>Total · {total.currency}</strong><strong>{formatCurrency(total.total, total.currency)}</strong></div>
                    </div>
                  ))}
                </div>
                <div className="cart-save-for-later">
                  <button type="button" onClick={saveCartForLater}>Save bag for later</button>
                  {cartSaveMessage && <p role="status">{cartSaveMessage}</p>}
                  {!cartSaveMessage && <p>Your bag is also saved in this browser automatically.</p>}
                </div>
                {canPlaceOrder ? (
                  <Link className="checkout-button drawer-checkout-link" href="/cart" onClick={() => setCartOpen(false)}>
                    View full bag &amp; checkout <span aria-hidden="true">→</span>
                  </Link>
                ) : (
                  <p className="checkout-note">
                    {cartCurrencyTotals.length > 1
                      ? "Your bag has items in more than one currency. Please checkout with one currency at a time."
                      : unavailableCartItems.length
                      ? "A store may have closed or a menu item is no longer available. Remove unavailable items to continue."
                      : "Live ordering is available for dishes from open vendor stores. Remove sample menu dishes to continue."}
                  </p>
                )}
                {!canPlaceOrder && <Link className="checkout-button drawer-checkout-link" href="/cart" onClick={() => setCartOpen(false)}>View full bag <span aria-hidden="true">→</span></Link>}
              </>
            ) : (
              <div className="cart-empty">
                <span aria-hidden="true">🥡</span>
                <h3>Your bag is looking hungry.</h3>
                <p>Find something delicious and we&apos;ll take it from here.</p>
                <button className="checkout-button" onClick={() => setCartOpen(false)}>Explore the menu</button>
              </div>
            )}
          </section>
        </div>,
        document.body
      )}
    </main>
  );
}
