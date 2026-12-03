"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { API_BASE, ApiError, apiRequest } from "@/lib/api";

type Account = { id: string; name: string; role: "CUSTOMER" | "VENDOR" | "DELIVERY_AGENT" };
type DeliveryOrder = {
  id: string;
  status: "PENDING" | "CONFIRMED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  customerName: string;
  deliveryAddress: string;
  createdAt: string;
  store: { id: string; name: string };
  customer: { id: string; name: string };
  items: Array<{ id: string; name: string; quantity: number }>;
};

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export default function DeliveryPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [error, setError] = useState("");
  const lastLocationSentAt = useRef(0);
  const locationRequestActive = useRef(false);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: Account }>("/auth/me")
      .then(({ user }) => { if (active) setAccount(user); })
      .catch((cause: unknown) => {
        if (active && !(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : "Could not check your account.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (account?.role !== "DELIVERY_AGENT") return;
    let active = true;
    async function refreshOrders() {
      try {
        const latest = await apiRequest<DeliveryOrder[]>("/orders/delivery-agent");
        if (active) {
          setOrders(latest);
          if (!latest.some((order) => order.status === "OUT_FOR_DELIVERY")) {
            setSharingLocation(false);
          }
          setError("");
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load assigned deliveries.");
      } finally {
        if (active) setOrdersLoading(false);
      }
    }

    void refreshOrders();
    const source = new EventSource(`${API_BASE}/orders/delivery-agent/events`, { withCredentials: true });
    source.addEventListener("order.updated", () => { void refreshOrders(); });
    const fallback = window.setInterval(() => { void refreshOrders(); }, 15_000);
    return () => {
      active = false;
      source.close();
      window.clearInterval(fallback);
    };
  }, [account?.role]);

  useEffect(() => {
    const hasActiveDelivery = orders.some((order) => order.status === "OUT_FOR_DELIVERY");
    if (!sharingLocation || !hasActiveDelivery) return;
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (locationRequestActive.current || Date.now() - lastLocationSentAt.current < 10_000) return;
        locationRequestActive.current = true;
        void apiRequest<{ updatedAt: string }>("/orders/delivery-agent/location", {
          method: "PATCH",
          body: JSON.stringify({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          })
        })
          .then(({ updatedAt }) => {
            lastLocationSentAt.current = Date.now();
            setLocationMessage(`Location shared at ${dateFormat.format(new Date(updatedAt))}.`);
            setError("");
          })
          .catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : "Could not share your location.");
          })
          .finally(() => { locationRequestActive.current = false; });
      },
      (cause) => {
        setError(cause.code === cause.PERMISSION_DENIED
          ? "Location permission was denied. Allow location access in your browser settings to share your route."
          : cause.message || "Could not read your current location.");
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [orders, sharingLocation]);

  async function signOut() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      setAccount(null);
      setOrders([]);
      setSharingLocation(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  if (loading) {
    return <main className="delivery-page"><p className="vendor-hub-loading">Checking your account...</p></main>;
  }

  return (
    <main className="delivery-page">
      <header className="vendor-hub-header">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <nav aria-label="Delivery navigation"><Link href="/account">Account</Link><Link href="/">Marketplace</Link></nav>
        {account && <button onClick={() => void signOut()}>Sign out</button>}
      </header>
      <div className="delivery-content">
        {error && <p className="vendor-alert" role="alert">{error}</p>}
        {!account ? (
          <section className="vendor-hub-gate">
            <span className="eyebrow">DELIVERY PARTNER</span>
            <h1>Bring good food <em>closer.</em></h1>
            <p>Sign in to your delivery-agent account to see assigned orders and share your live location with customers.</p>
            <Link className="vendor-hub-primary" href="/account">Sign in or create an account <span>→</span></Link>
          </section>
        ) : account.role !== "DELIVERY_AGENT" ? (
          <section className="vendor-hub-gate">
            <span className="eyebrow">DELIVERY PARTNER</span>
            <h1>Ready to deliver?</h1>
            <p>Activate delivery-agent access from your customer account to start accepting assigned orders.</p>
            <Link className="vendor-hub-primary" href="/account">Open your account <span>→</span></Link>
          </section>
        ) : (
          <>
            <section className="vendor-hub-welcome">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> DELIVERY WORKSPACE</span>
                <h1>Welcome, <em>{account.name.split(" ")[0]}.</em></h1>
                <p>See your assigned deliveries and share your route when you are on the way.</p>
              </div>
              <span className="vendor-hub-live is-live"><i /> ASSIGNED DELIVERIES</span>
            </section>
            <section className="delivery-location-panel">
              <div>
                <span className="eyebrow">LIVE LOCATION</span>
                <strong>{sharingLocation ? "Sharing your location" : "Location sharing is off"}</strong>
                <p>{locationMessage || "Location is shared only while this page is open and you have an active delivery."}</p>
              </div>
              <button
                type="button"
                disabled={!orders.some((order) => order.status === "OUT_FOR_DELIVERY")}
                onClick={() => {
                  setError("");
                  if (!sharingLocation && !navigator.geolocation) {
                    setError("This browser does not support location sharing.");
                    return;
                  }
                  setSharingLocation((sharing) => !sharing);
                }}
              >
                {sharingLocation ? "Stop sharing" : "Start sharing"}
              </button>
            </section>
            <section className="vendor-hub-orders">
              <div className="vendor-hub-section-heading">
                <div><span className="eyebrow">YOUR ROUTE</span><h2>Assigned orders</h2></div>
                <span>{orders.length} {orders.length === 1 ? "order" : "orders"}</span>
              </div>
              {ordersLoading && orders.length === 0 ? (
                <div className="vendor-hub-empty">Loading your deliveries...</div>
              ) : orders.length === 0 ? (
                <div className="vendor-hub-empty"><span>🚲</span><strong>No deliveries assigned yet</strong><p>When a vendor assigns you an order, it will appear here.</p></div>
              ) : (
                <div className="delivery-order-list">
                  {orders.map((order) => (
                    <article className="delivery-order-card" key={order.id}>
                      <div className="vendor-hub-order-top">
                        <div>
                          <span>ORDER {order.id.slice(-8).toUpperCase()}</span>
                          <h3>{order.store.name}</h3>
                          <small>{dateFormat.format(new Date(order.createdAt))}</small>
                        </div>
                        <span className={`vendor-hub-order-status status-${order.status.toLowerCase().replaceAll("_", "-")}`}>{order.status.replaceAll("_", " ")}</span>
                      </div>
                      <p><strong>Customer:</strong> {order.customer.name}</p>
                      <p><strong>Deliver to:</strong> {order.deliveryAddress}</p>
                      <div className="delivery-order-items">
                        {order.items.map((item) => <span key={item.id}>{item.quantity} × {item.name}</span>)}
                      </div>
                      {order.status === "OUT_FOR_DELIVERY"
                        ? <p className="delivery-order-live">Share your location while you are on the way. The customer will be able to confirm receipt.</p>
                        : <p className="delivery-order-live">The vendor will mark the order out for delivery when it is ready.</p>}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
