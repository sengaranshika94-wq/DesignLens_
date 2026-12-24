import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import Hero from '@/components/landing/Hero';
import HowItWorks from '@/components/landing/HowItWorks';
import Features from '@/components/landing/Features';
import ProductPreview from '@/components/landing/ProductPreview';
import Pricing from '@/components/landing/Pricing';
import './landing.css';
import '@/components/landing/cards.css';

export default function LandingPage() {
  return (
    <div className="dl-landing min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="dl-container">
        <main>
          <Hero />
          <ProductPreview />
          <HowItWorks />
          <Features />
          <Pricing />
        </main>
        <Footer />
      </div>
    </div>
  );
}
