"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";

export type PromoSlide = {
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  href: string;
  action: string;
};

export default function PromoCarousel({
  slides,
  label = "Discover Savor"
}: {
  slides: PromoSlide[];
  label?: string;
}) {
  const [active, setActive] = useState(0);
  const slide = slides[active];

  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  function move(direction: number) {
    setActive((current) => (current + direction + slides.length) % slides.length);
  }

  if (!slide) return null;

  return (
    <section className="promo-carousel" aria-label={label}>
      <div className="promo-carousel-photo" style={{ backgroundImage: `url("${slide.image}")` }} aria-hidden="true">
        <span className="promo-carousel-photo-label"><Sparkles size={13} /> THE SAVOR EDIT</span>
        <div className="promo-carousel-controls">
          <button type="button" onClick={() => move(-1)} aria-label="Previous promotion"><ArrowLeft size={16} /></button>
          <button type="button" onClick={() => move(1)} aria-label="Next promotion"><ArrowRight size={16} /></button>
        </div>
      </div>
      <div className="promo-carousel-copy" key={active}>
        <span className="promo-carousel-eyebrow">{slide.eyebrow}</span>
        <h2>{slide.title}</h2>
        <p>{slide.description}</p>
        <Link href={slide.href}>{slide.action}<ArrowRight size={15} aria-hidden="true" /></Link>
        <div className="promo-carousel-dots" role="tablist" aria-label="Choose a promotion">
          {slides.map((item, index) => (
            <button
              type="button"
              role="tab"
              aria-label={`Show promotion ${index + 1}: ${item.eyebrow}`}
              aria-selected={active === index}
              key={item.eyebrow}
              onClick={() => setActive(index)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
