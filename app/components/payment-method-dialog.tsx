"use client";

import { useState } from "react";
import { Check, CreditCard, X } from "lucide-react";

export type PaymentProvider = "PAYSTACK" | "FLUTTERWAVE";
export type PaymentProviders = { paystack: boolean; flutterwave: boolean };

export default function PaymentMethodDialog({
  providers,
  currency,
  total,
  busy,
  onClose,
  onConfirm
}: {
  providers: PaymentProviders;
  currency: string;
  total: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (provider: PaymentProvider) => void;
}) {
  const [selected, setSelected] = useState<PaymentProvider | null>(null);
  const ready = selected === "PAYSTACK"
    ? providers.paystack
    : selected === "FLUTTERWAVE"
      ? providers.flutterwave
      : false;
  const hasProvider = providers.paystack || providers.flutterwave;

  return (
    <div className="payment-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="payment-method-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title">
        <button className="payment-dialog-close" type="button" onClick={onClose} disabled={busy} aria-label="Close payment options"><X size={18} /></button>
        <span className="payment-dialog-icon"><CreditCard size={21} /></span>
        <span className="eyebrow"><span className="eyebrow-line" /> SECURE CHECKOUT</span>
        <h2 id="payment-dialog-title">Choose how to <em>pay.</em></h2>
        <p className="payment-dialog-intro">You’ll finish securely with your selected payment provider.</p>
        <div className="payment-method-list">
          {([
            { id: "PAYSTACK" as const, title: "Paystack", detail: "Cards, bank and supported local methods", ready: providers.paystack },
            { id: "FLUTTERWAVE" as const, title: "Flutterwave", detail: "Cards and supported local methods", ready: providers.flutterwave }
          ]).map((provider) => (
            <button
              type="button"
              className={`payment-method-option${selected === provider.id ? " is-selected" : ""}`}
              key={provider.id}
              onClick={() => setSelected(provider.id)}
              aria-pressed={selected === provider.id}
            >
              <span className={`payment-provider-mark provider-${provider.id.toLowerCase()}`}>{provider.id === "PAYSTACK" ? "P" : "F"}</span>
              <span className="payment-provider-copy">
                <strong>{provider.title}</strong>
                <small>{provider.ready ? provider.detail : "Not configured yet — add provider credentials to enable"}</small>
              </span>
              <span className="payment-provider-check">{selected === provider.id && <Check size={14} />}</span>
            </button>
          ))}
        </div>
        <div className="payment-dialog-total">
          <span>Total · {currency}</span>
          <strong>{total}</strong>
        </div>
        {!hasProvider && <p className="payment-provider-notice" role="status">Add `PAYSTACK_SECRET_KEY` or `FLUTTERWAVE_SECRET_KEY` and `FLUTTERWAVE_WEBHOOK_SECRET_HASH` to the backend environment to enable payments.</p>}
        <button className="payment-confirm-button" type="button" disabled={!ready || busy} onClick={() => selected && onConfirm(selected)}>
          {busy ? "Connecting securely..." : ready ? `Continue with ${selected === "PAYSTACK" ? "Paystack" : "Flutterwave"}` : "Choose an enabled provider"}
          <span>→</span>
        </button>
        <small className="payment-security-note">Payment details are handled by your chosen provider. Savor never stores card details.</small>
      </section>
    </div>
  );
}
