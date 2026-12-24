import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export default function Pricing() {
  const { user } = useAuth();
  return (
    <section id="plans" className="dl-section flex flex-wrap items-center justify-between gap-6 !border-0">
      <div>
        <h2>Start with a free audit.</h2>
        <p className="mt-3">Website and screenshot analysis are free. Pro and Team plans are coming later.</p>
      </div>
      <Link to={user ? '/analyze' : '/register'} className="dl-action">
        {user ? 'Analyze my website' : 'Create free account'}
        <ArrowRight size={17} />
      </Link>
    </section>
  );
}
