'use client';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="login">
      <section className="panel login-card">
        <h1>Não foi possível abrir o Radar</h1>
        <p>Verifique a ligação e tente novamente.</p>
        <Button onClick={reset}>Tentar novamente</Button>
      </section>
    </main>
  );
}
