"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { API_BASE, ApiError, apiRequest } from "@/lib/api";
import ConnectionNotice from "@/app/components/connection-notice";
import OrderChat from "@/app/components/order-chat";
import PromoCarousel from "@/app/components/promo-carousel";
import { useToast } from "@/app/components/toast-provider";
import { formatCurrency } from "@/lib/store-currency";
import { authSchema, registrationPasswordSchema, reviewSchema } from "@/lib/validation";
import { Eye, EyeOff, Leaf, ShieldCheck } from "lucide-react";

type Account = {
  id: string;
  name: string;
  email: string;
  role: "CUSTOMER" | "VENDOR" | "DELIVERY_AGENT";
};

type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

type CustomerOrder = {
  id: string;
  unreadMessageCount: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  deliveryAddress: string;
  deliveryAgent: {
    id: string;
    name: string;
    deliveryLatitude: number | null;
    deliveryLongitude: number | null;
    deliveryLocationUpdatedAt: string | null;
  } | null;
  store: {
    id: string;
    name: string;
    currency: string;
    whatsappNumber: string | null;
    reviews: Array<{
      id: string;
      rating: number;
      comment: string;
      createdAt: string;
      customer: { name: string };
    }>;
  };
  items: Array<{ id: string; name: string; unitPrice: number; quantity: number }>;
  total: number;
  review: CustomerReview | null;
};

type CustomerReview = { id: string; rating: number; comment: string; createdAt: string };

const orderProgress: OrderStatus[] = [
  "CONFIRMED",
  "PREPARING",
  "READY",
  "OUT_FOR_DELIVERY",
  "DELIVERED"
];

const orderStatusLabels: Record<OrderStatus, string> = {
  PENDING: "Awaiting confirmation",
  CONFIRMED: "Confirmed",
  PREPARING: "Being prepared",
  READY: "Ready for delivery",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};

const orderDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function returnToCheckoutIfRequested(account: Account) {
  const params = new URLSearchParams(window.location.search);
  if (account.role === "CUSTOMER" && params.get("returnTo") === "checkout") {
    window.location.replace("/cart?checkout=1");
  }
}

export default function AccountPage() {
  const { notify } = useToast();
  const router = useRouter();
  const [user, setUser] = useState<Account | null>(null);
  const [mode, setMode] = useState<"register" | "login">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersLive, setOrdersLive] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; comment: string }>>({});
  const [reviewSubmitting, setReviewSubmitting] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [deliveryAgentBusy, setDeliveryAgentBusy] = useState(false);
  const [confirmingDelivery, setConfirmingDelivery] = useState("");
  const [deliveryError, setDeliveryError] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

  useEffect(() => {
    if (user?.role !== "CUSTOMER") return;

    let active = true;
    async function refreshOrders() {
      try {
        const latest = await apiRequest<CustomerOrder[]>("/orders/customer");
        if (active) {
          setOrders(latest);
          setOrdersError("");
        }
      } catch (cause) {
        if (active) {
          setOrdersError(cause instanceof Error ? cause.message : "Could not load your order updates.");
        }
      } finally {
        if (active) setOrdersLoading(false);
      }
    }

    void refreshOrders();
    const source = new EventSource(`${API_BASE}/orders/customer/events`, { withCredentials: true });
    source.onopen = () => { if (active) setOrdersLive(true); };
    source.onerror = () => { if (active) setOrdersLive(false); };
    source.addEventListener("order.updated", () => { void refreshOrders(); });
    source.addEventListener("message.created", () => { void refreshOrders(); });
    const fallback = window.setInterval(() => { void refreshOrders(); }, 15_000);

    return () => {
      active = false;
      source.close();
      window.clearInterval(fallback);
    };
  }, [user?.role]);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: Account }>("/auth/me")
      .then(({ user: account }) => {
        if (!active) return;
        setUser(account);
        returnToCheckoutIfRequested(account);
      })
      .catch((cause: unknown) => {
        if (active && !(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : "Could not check your account.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const register = mode === "register";
    const parsed = authSchema.safeParse({
      name: register ? name : undefined,
      email,
      password
    });
    const registrationPassword = register ? registrationPasswordSchema.safeParse(password) : null;
    if (!parsed.success || (registrationPassword && !registrationPassword.success)) {
      const message = !parsed.success
        ? parsed.error.issues[0]?.message ?? "Check your details and try again."
        : registrationPassword?.success === false
          ? registrationPassword.error.issues[0]?.message ?? "Choose a stronger password."
          : "Check your details and try again.";
      setError(message);
      notify(message, "error");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      if (register) {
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
      setPassword("");
      notify(`${register ? "Welcome to Savor" : "Welcome back"}, ${account.name}.`, "success");
      if (account.role === "VENDOR") {
        router.replace("/vendor/dashboard");
        return;
      }
      returnToCheckoutIfRequested(account);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not sign in. Please try again.";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    setError("");
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      setUser(null);
      setPassword("");
      setOrders([]);
      setOrdersLoading(true);
      setOrdersLive(false);
      setOrdersError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>, order: CustomerOrder) {
    event.preventDefault();
    const draft = reviewDrafts[order.id] ?? { rating: 5, comment: "" };
    const parsed = reviewSchema.safeParse({ rating: draft.rating, comment: draft.comment });
    if (!parsed.success) {
      setReviewError(parsed.error.issues[0]?.message ?? "Check your review and try again.");
      return;
    }
    setReviewSubmitting(order.id);
    setReviewError("");
    try {
      const review = await apiRequest<CustomerReview>(`/orders/${encodeURIComponent(order.id)}/review`, {
        method: "POST",
        body: JSON.stringify(parsed.data)
      });
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, review } : item));
      notify("Thanks for sharing your review.", "success");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not save your review.";
      setReviewError(message);
      notify(message, "error");
    } finally {
      setReviewSubmitting("");
    }
  }

  async function becomeDeliveryAgent() {
    setDeliveryAgentBusy(true);
    setError("");
    try {
      const { user: agent } = await apiRequest<{ user: Account }>("/auth/become-delivery-agent", {
        method: "POST"
      });
      setUser(agent);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not activate delivery-agent access.");
    } finally {
      setDeliveryAgentBusy(false);
    }
  }

  async function confirmDelivery(order: CustomerOrder) {
    setConfirmingDelivery(order.id);
    setDeliveryError("");
    try {
      const updated = await apiRequest<CustomerOrder>(
        `/orders/${encodeURIComponent(order.id)}/confirm-delivery`,
        { method: "POST" }
      );
      setOrders((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (cause) {
      setDeliveryError(cause instanceof Error ? cause.message : "Could not confirm this delivery.");
    } finally {
      setConfirmingDelivery("");
    }
  }

  const connectionIssue = Boolean(error && (/Can't reach Savor|not connected to the API|Failed to fetch/i.test(error) || error.includes(API_BASE)));

  return (
    <main className="account-page">
      <header className="app-topbar">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <nav className="app-topbar-nav" aria-label="Account">
          <Link href="/">Marketplace</Link>
          <Link href="/cart">Bag</Link>
        </nav>
      </header>
      <section className="account-layout">
        <div className="account-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR SEAT AT THE TABLE</div>
          <h1>Good things<br />are better <em>together.</em></h1>
          <p>Create an account once, then follow every kitchen update from confirmation to delivery.</p>
          <div className="account-benefit-row">
            <span><Leaf size={16} /> Local kitchens</span>
            <span><ShieldCheck size={16} /> Thoughtful ingredients</span>
          </div>
          <Link className="account-vendor-link" href="/vendor">Want to sell your food? Open a vendor store ↗</Link>
          <PromoCarousel
            label="Discover Savor"
            slides={[
              {
                eyebrow: "YOUR NEIGHBORHOOD, SERVED",
                title: "Meet your next favorite kitchen.",
                description: "Good food from independent cooks, made with care and close to home.",
                image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=85",
                href: "/story",
                action: "The Savor story"
              },
              {
                eyebrow: "A LITTLE MORE FOOD CLARITY",
                title: "Get to know what’s on your plate.",
                description: "Explore a friendly nutrition snapshot for a meal or packaged food.",
                image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=85",
                href: "/fitness-guide",
                action: "Explore the food guide"
              }
            ]}
          />
        </div>
        <section className="account-card">
          {loading ? (
            <p className="vendor-loading">Checking your account...</p>
          ) : user ? (
            <div className="account-profile">
              <span className="vendor-panel-icon">✳</span>
              <span className="eyebrow">YOU&apos;RE SIGNED IN</span>
              <h2>Welcome, {user.name}.</h2>
              <p>{user.email}</p>
              <span className="account-role">
                {user.role === "VENDOR" ? "Vendor account" : user.role === "DELIVERY_AGENT" ? "Delivery agent account" : "Customer account"}
              </span>
              {user.role === "CUSTOMER" && <a className="account-orders-link" href="#customer-orders-title">Track my orders <span>↓</span></a>}
              <Link href={user.role === "VENDOR" ? "/vendor" : user.role === "DELIVERY_AGENT" ? "/delivery" : "/"} className="vendor-primary account-action">
                {user.role === "VENDOR" ? "Go to your store" : user.role === "DELIVERY_AGENT" ? "Open delivery dashboard" : "Find something delicious"} <span>→</span>
              </Link>
              {user.role === "CUSTOMER" && (
                <button className="account-switch" disabled={deliveryAgentBusy} onClick={() => void becomeDeliveryAgent()}>
                  {deliveryAgentBusy ? "Setting up..." : "Become a delivery agent"}
                </button>
              )}
              <button className="account-switch" onClick={() => void signOut()}>Sign out</button>
            </div>
          ) : (
            <>
              <div className="eyebrow"><span className="eyebrow-line" /> {mode === "register" ? "COME ON IN" : "GOOD TO HAVE YOU BACK"}</div>
              <h2>{mode === "register" ? "Create your account" : "Sign in to Savor"}</h2>
              <p className="account-card-intro">A few details, then you’re ready to order from local kitchens.</p>
              {connectionIssue && error ? (
                <ConnectionNotice
                  message={error}
                  onRetry={() => window.location.reload()}
                />
              ) : null}
              <form className="vendor-form account-form" onSubmit={submit}>
                {mode === "register" && (
                  <label className="vendor-field-wide">
                    Your name
                    <input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Alex Morgan" />
                  </label>
                )}
                <label className="vendor-field-wide">
                  Email address
                  <input required type="email" maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
                </label>
                <label className="vendor-field-wide account-password-field">
                  Password
                  <span className="account-password-wrap">
                    <input required type={passwordVisible ? "text" : "password"} minLength={mode === "register" ? 10 : 1} maxLength={72} autoComplete={mode === "register" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 10 characters" : "Your password"} />
                    <button type="button" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? "Hide password" : "Show password"} aria-pressed={passwordVisible}>
                      {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
                {error && !connectionIssue ? <p className="vendor-alert account-error" role="alert">{error}</p> : null}
                <button className="vendor-primary vendor-field-wide" type="submit" disabled={submitting}>
                  {submitting ? "Please wait..." : mode === "register" ? "Create my account" : "Sign in"} <span>→</span>
                </button>
              </form>
              <p className="account-switch">
                {mode === "register" ? "Already have an account?" : "New to Savor?"}{" "}
                <button onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); setPasswordVisible(false); }}>
                  {mode === "register" ? "Sign in" : "Create an account"}
                </button>
              </p>
            </>
          )}
          {error && user ? <p className="vendor-alert account-error" role="alert">{error}</p> : null}
        </section>
      </section>
      {user?.role === "CUSTOMER" && (
        <section className="customer-orders" aria-labelledby="customer-orders-title">
          <div className="customer-orders-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> FROM KITCHEN TO YOUR DOOR</div>
              <h2 id="customer-orders-title">Your <em>orders.</em></h2>
              <p>Follow each order as the kitchen confirms, prepares, and sends it your way.</p>
            </div>
            <span className={`customer-orders-live${ordersLive ? " is-live" : ""}`} role="status">
              <i /> {ordersLive ? "LIVE UPDATES" : "RECONNECTING"}
            </span>
          </div>
          {ordersError && <p className="vendor-alert customer-orders-alert" role="alert">{ordersError}</p>}
          {ordersLoading && orders.length === 0 ? (
            <div className="customer-orders-empty"><p>Loading your latest orders...</p></div>
          ) : orders.length === 0 ? (
            <div className="customer-orders-empty">
              <span aria-hidden="true">🥡</span>
              <strong>No orders yet</strong>
              <p>Your orders and kitchen updates will show up here.</p>
              <Link className="vendor-primary customer-orders-browse" href="/">Explore the menu <span>→</span></Link>
            </div>
          ) : (
            <div className="customer-order-list">
              {orders.map((order) => {
                const currentStep = orderProgress.indexOf(order.status);
                const cancelled = order.status === "CANCELLED";
                const otherReviews = order.store.reviews.filter((review) => review.id !== order.review?.id);
                return (
                  <article className="customer-order-card" key={order.id}>
                    <div className="customer-order-top">
                      <div>
                        <span className="customer-order-id">ORDER {order.id.slice(-8).toUpperCase()}</span>
                        <h3>{order.store.name}</h3>
                        <time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time>
                      </div>
                      <span className={`customer-order-status status-${order.status.toLowerCase().replaceAll("_", "-")}`}>
                        <i /> {orderStatusLabels[order.status]}
                      </span>
                    </div>
                    <p className="customer-order-updated">
                      Updated {orderDate.format(new Date(order.updatedAt))}
                    </p>
                    {order.status === "OUT_FOR_DELIVERY" && order.deliveryAgent && (
                      <section className="courier-tracking" aria-label="Courier tracking">
                        <div className="courier-tracking-heading">
                          <div>
                            <span className="eyebrow">YOUR COURIER</span>
                            <strong>{order.deliveryAgent.name}</strong>
                            <p>Delivering to {order.deliveryAddress}</p>
                          </div>
                          {order.deliveryAgent.deliveryLocationUpdatedAt && (
                            <time dateTime={order.deliveryAgent.deliveryLocationUpdatedAt}>
                              Updated {orderDate.format(new Date(order.deliveryAgent.deliveryLocationUpdatedAt))}
                            </time>
                          )}
                        </div>
                        {order.deliveryAgent.deliveryLatitude !== null && order.deliveryAgent.deliveryLongitude !== null ? (
                          <div className="courier-live-position">
                            <span><i /> Latest shared location</span>
                            <strong>
                              {order.deliveryAgent.deliveryLatitude.toFixed(5)}, {order.deliveryAgent.deliveryLongitude.toFixed(5)}
                            </strong>
                            <small>Location is displayed privately in your order tracking.</small>
                          </div>
                        ) : (
                          <p className="courier-tracking-waiting">Your courier has not shared a location yet. This page will update automatically.</p>
                        )}
                      </section>
                    )}
                    {order.status === "OUT_FOR_DELIVERY" && (
                      <div className="delivery-confirmation">
                        {deliveryError && <p className="vendor-alert" role="alert">{deliveryError}</p>}
                        <button
                          className="customer-review-submit"
                          disabled={confirmingDelivery === order.id}
                          onClick={() => void confirmDelivery(order)}
                        >
                          {confirmingDelivery === order.id ? "Confirming..." : "Confirm I received this order"}
                        </button>
                        <p>Let the vendor know your order has arrived.</p>
                      </div>
                    )}
                    {cancelled ? (
                      <p className="customer-order-cancelled">This order was cancelled. Contact the kitchen if you need more information.</p>
                    ) : (
                      <ol className="customer-order-progress" aria-label={`Order progress: ${orderStatusLabels[order.status]}`}>
                        {orderProgress.map((step, index) => {
                          const complete = order.status === "DELIVERED" || (currentStep >= 0 && index < currentStep);
                          const current = step === order.status || (order.status === "PENDING" && index === 0);
                          return (
                            <li className={`${complete ? "is-complete" : ""}${current ? " is-current" : ""}`} key={step}>
                              <span className="customer-order-step-dot">{complete ? "✓" : index + 1}</span>
                              <span>{order.status === "PENDING" && step === "CONFIRMED" ? "Awaiting confirm" : orderStatusLabels[step]}</span>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                    <div className="customer-order-items">
                      {order.items.map((item) => (
                        <div key={item.id}>
                          <span>{item.quantity} × {item.name}</span>
                          <span>{formatCurrency(item.unitPrice * item.quantity, order.store.currency)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="customer-order-bottom">
                      <span>Order total</span>
                      <strong>{formatCurrency(order.total, order.store.currency)}</strong>
                    </div>
                    <OrderChat
                      orderId={order.id}
                      participantId={user.id}
                      participantRole="CUSTOMER"
                      otherParticipantName={order.store.name}
                      unreadMessageCount={order.unreadMessageCount}
                      whatsappNumber={order.store.whatsappNumber}
                      storeName={order.store.name}
                    />
                    {order.review ? (
                      <div className="customer-order-own-review">
                        <span className="customer-review-stars" aria-label={`${order.review.rating} out of 5 stars`}>
                          {"★".repeat(order.review.rating)}{"☆".repeat(5 - order.review.rating)}
                        </span>
                        <strong>Your review</strong>
                        <p>{order.review.comment}</p>
                      </div>
                    ) : order.status === "DELIVERED" ? (
                      <form className="customer-review-form" onSubmit={(event) => void submitReview(event, order)}>
                        <h4>How was your order?</h4>
                        <fieldset>
                          <legend>Your rating</legend>
                          {[1, 2, 3, 4, 5].map((rating) => (
                            <button
                              aria-label={`Rate ${rating} out of 5`}
                              aria-pressed={(reviewDrafts[order.id]?.rating ?? 5) === rating}
                              className={(reviewDrafts[order.id]?.rating ?? 5) >= rating ? "is-selected" : ""}
                              key={rating}
                              onClick={() => setReviewDrafts((current) => ({
                                ...current,
                                [order.id]: { rating, comment: current[order.id]?.comment ?? "" }
                              }))}
                              type="button"
                            >★</button>
                          ))}
                        </fieldset>
                        <label htmlFor={`review-${order.id}`}>Share a few words
                          <textarea
                            id={`review-${order.id}`}
                            required
                            minLength={5}
                            maxLength={1000}
                            value={reviewDrafts[order.id]?.comment ?? ""}
                            onChange={(event) => setReviewDrafts((current) => ({
                              ...current,
                              [order.id]: { rating: current[order.id]?.rating ?? 5, comment: event.target.value }
                            }))}
                            placeholder="What did you enjoy?"
                          />
                        </label>
                        {reviewError && <p className="customer-review-error" role="alert">{reviewError}</p>}
                        <button className="customer-review-submit" disabled={reviewSubmitting === order.id}>
                          {reviewSubmitting === order.id ? "Saving review..." : "Share review"}
                        </button>
                      </form>
                    ) : null}
                    {otherReviews.length > 0 && (
                      <div className="customer-store-reviews">
                        <h4>More from {order.store.name}</h4>
                        {otherReviews.map((review) => (
                          <article key={review.id}>
                            <div>
                              <strong>{review.customer.name}</strong>
                              <span className="customer-review-stars" aria-label={`${review.rating} out of 5 stars`}>
                                {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                              </span>
                            </div>
                            <p>{review.comment}</p>
                          </article>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          <p className="customer-orders-note">
            {ordersLive
              ? "This page updates automatically when the kitchen changes your order status."
              : "Live updates are reconnecting. Your orders will refresh automatically in the meantime."}
          </p>
        </section>
      )}
      <footer className="vendor-footer"><span>Made with care in Brooklyn, NY.</span><Link href="/">Back to Savor</Link></footer>
    </main>
  );
}
