import Link from "next/link";
import { ArrowDown, ArrowRight, Heart, Leaf, MapPin, Sparkles } from "lucide-react";
import PromoCarousel from "@/app/components/promo-carousel";

export const metadata = {
  title: "Our story — Savor",
  description: "A neighborhood marketplace for food made with care."
};

export default function StoryPage() {
  return (
    <main className="story-page">
      <header className="editorial-header">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/">Marketplace</Link>
          <Link href="/fitness-guide">Food guide</Link>
          <Link href="/contact">Contact</Link>
        </nav>
        <Link className="story-header-cta" href="/">Find your next favorite <ArrowRight size={15} /></Link>
      </header>

      <section className="story-hero">
        <div className="story-hero-copy">
          <span className="story-kicker"><Sparkles size={14} /> A TABLE WITH ROOM FOR EVERYONE</span>
          <h1>Good food brings<br />us <em>closer.</em></h1>
          <p>Savor is a neighborhood marketplace built around the cooks, kitchens, and little rituals that make a meal feel like more than a meal.</p>
          <a className="story-scroll-link" href="#why-savor">A little more about us <ArrowDown size={15} /></a>
        </div>
        <div className="story-hero-art" aria-label="A colorful table of fresh food" role="img">
          <span className="story-art-note"><Heart size={14} fill="currentColor" /> Made with care</span>
          <span className="story-art-stamp">GOOD FOOD<br /><b>✳</b><br />GOOD MOOD</span>
        </div>
        <span className="story-hero-index">01 — OUR TABLE</span>
      </section>

      <section className="story-manifesto" id="why-savor">
        <span className="eyebrow"><span className="eyebrow-line" /> WHAT WE BELIEVE</span>
        <h2>Every neighborhood has a story.<br />Ours starts <em>in the kitchen.</em></h2>
        <p>We think the best food has a person, a place, and a little intention behind it. Savor helps local cooks share their menus with the people around them, and helps neighbors discover something worth coming back for.</p>
      </section>

      <section className="story-values">
        <article>
          <span><MapPin size={20} /></span>
          <small>01 / CLOSE TO HOME</small>
          <h3>Local by nature.</h3>
          <p>Discover independent kitchens and food makers in your neighborhood, not an endless sea of anonymous menus.</p>
        </article>
        <article>
          <span><Leaf size={20} /></span>
          <small>02 / MADE WITH CARE</small>
          <h3>Goodness, made fresh.</h3>
          <p>Find thoughtful meals prepared by people who care about what they put on the table.</p>
        </article>
        <article>
          <span><Heart size={20} /></span>
          <small>03 / BETTER TOGETHER</small>
          <h3>A seat for everyone.</h3>
          <p>Customers, cooks, and delivery partners all help make the neighborhood food community feel alive.</p>
        </article>
      </section>

      <section className="story-feature">
        <div className="story-feature-image" role="img" aria-label="Friends sharing a meal" />
        <div>
          <span className="eyebrow"><span className="eyebrow-line" /> OUR FAVORITE INGREDIENT</span>
          <h2>It’s not just what’s <em>cooking.</em></h2>
          <p>It’s the care in a family recipe. The courage to start a tiny kitchen. The joy of finding your new favorite dish down the street. We’re here for all of it.</p>
          <Link href="/vendor" className="story-feature-link">Bring your kitchen to Savor <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="story-more">
        <PromoCarousel
          label="More from Savor"
          slides={[
            {
              eyebrow: "FIND SOMETHING DELICIOUS",
              title: "Your neighborhood is cooking.",
              description: "Explore open kitchens, thoughtful menus, and the people behind them.",
              image: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=85",
              href: "/",
              action: "Explore the marketplace"
            },
            {
              eyebrow: "FOOD, WITH A LITTLE MORE CLARITY",
              title: "Curious about your plate?",
              description: "Get a friendly nutrition snapshot for a meal or packaged product.",
              image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=85",
              href: "/fitness-guide",
              action: "Explore the food guide"
            }
          ]}
        />
      </section>
      <footer className="editorial-footer">
        <Link className="wordmark" href="/">savor<span className="wordmark-dot">.</span></Link>
        <span>Good food, good mood.</span>
        <Link href="/contact">Say hello <ArrowRight size={14} /></Link>
      </footer>
    </main>
  );
}
