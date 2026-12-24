import Logo from '@/components/Logo';

export default function Footer() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-5 border-t py-8">
      <Logo size="lg" />
      <a className="dl-link" href="#product">
        Back to demo ↑
      </a>
      <p className="text-base text-muted-foreground">© {new Date().getFullYear()} DesignLens</p>
    </footer>
  );
}
