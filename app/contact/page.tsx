"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Mail, MessageCircle, X } from "lucide-react";
import PromoCarousel from "@/app/components/promo-carousel";
import { useToast } from "@/app/components/toast-provider";
import { apiRequest } from "@/lib/api";
import { contactSchema } from "@/lib/validation";

export default function ContactPage() {
  const { notify } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = contactSchema.safeParse({ name, email, message });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]?.message ?? "Check your details and try again.";
      setError(issue);
      notify(issue, "error");
      return;
    }

    setSending(true);
    setError("");
    try {
      await apiRequest<{ message: string }>("/contact", {
        method: "POST",
        body: JSON.stringify(parsed.data)
      });
      setSent(true);
      setName("");
      setEmail("");
      setMessage("");
      notify("Your note is on its way. We’ll be in touch soon.", "success");
    } catch (cause) {
      const issue = cause instanceof Error ? cause.message : "We couldn’t send your message. Please try again.";
      setError(issue);
      notify(issue, "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="contact-page">
      <header className="editorial-header">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/">Marketplace</Link>
          <Link href="/story">Our story</Link>
        </nav>
      </header>
      <div className="contact-backdrop" aria-hidden="true" />
      <section className="contact-dialog" role="dialog" aria-modal="true" aria-labelledby="contact-title">
        <Link className="contact-close" href="/" aria-label="Close contact window"><X size={18} /></Link>
        <div className="contact-dialog-promo">
          <PromoCarousel
            label="A little more Savor"
            slides={[
              {
                eyebrow: "GOOD FOOD, GOOD NEIGHBORS",
                title: "Made nearby. Shared with love.",
                description: "Meet the independent kitchens bringing a little more joy to the table.",
                image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=85",
                href: "/story",
                action: "Our story"
              },
              {
                eyebrow: "A FRESH PERSPECTIVE",
                title: "Feel good about what’s on your plate.",
                description: "Get helpful nutrition estimates for meals and packaged foods.",
                image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=85",
                href: "/fitness-guide",
                action: "Visit the food guide"
              }
            ]}
          />
          <div className="contact-promo-footer">
            <span><MessageCircle size={16} /> Real people, good food</span>
            <Link href="/vendor">Cook with us <ArrowUpRight size={14} /></Link>
          </div>
        </div>
        <div className="contact-dialog-content">
          <span className="contact-icon"><Mail size={20} /></span>
          <span className="eyebrow"><span className="eyebrow-line" /> WE’RE ALL EARS</span>
          <h1 id="contact-title">Let’s <em>talk.</em></h1>
          <p>Questions about an order, a local kitchen, or bringing your food to Savor? Send us a note.</p>
          {sent ? (
            <div className="contact-success" role="status">
              <span><Check size={18} /></span>
              <strong>Message received</strong>
              <p>Thanks for reaching out. We’ll get back to you as soon as we can.</p>
              <button type="button" onClick={() => setSent(false)}>Send another note</button>
            </div>
          ) : (
            <form className="contact-form" onSubmit={(event) => void submit(event)}>
              <label>Your name
                <input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Alex Morgan" />
              </label>
              <label>Email address
                <input required type="email" maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              </label>
              <label>Your message
                <textarea required minLength={10} maxLength={1200} rows={4} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="How can we help?" />
              </label>
              {error && <p className="contact-error" role="alert">{error}</p>}
              <button className="contact-send" type="submit" disabled={sending}>
                {sending ? "Sending your note..." : "Send message"} <ArrowUpRight size={16} />
              </button>
            </form>
          )}
          <small>We’ll only use your email to reply to this message.</small>
        </div>
      </section>
    </main>
  );
}
