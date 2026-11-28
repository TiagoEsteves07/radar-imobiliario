import { Radar } from '@/components/radar';
import { Building2, LockKeyhole } from 'lucide-react';
import { context, dataset } from '@/lib/server';
import { config } from '@/lib/supabase';
import { signIn, signOut } from './actions';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  const { auth } = await searchParams;
  const ctx = await context();
  if (ctx?.workspace)
    return (
      <Radar
        initial={await dataset(ctx)}
        workspace={ctx.workspace.name}
        email={ctx.user.email ?? ''}
        integrated={Boolean(
          process.env.RADAR_INGEST_TOKEN_SHA256 &&
          process.env.SUPABASE_SECRET_KEY &&
          process.env.RADAR_INGEST_WORKSPACE_ID === ctx.workspace.id,
        )}
      />
    );
  return (
    <main className="login">
      <section className="panel login-card">
        <span className="logo">
          <Building2 size={24} />
        </span>
        <h1>Radar Imobiliário</h1>
        <p className="muted">
          <LockKeyhole size={15} /> Espaço privado por convite
        </p>
        {!config() ? (
          <p>
            Configure a ligação ao Supabase para abrir o espaço de trabalho.
          </p>
        ) : ctx ? (
          <>
            <p>A sua conta ainda não está associada a um espaço.</p>
            <form action={signOut}>
              <button className="button outline">Terminar sessão</button>
            </form>
          </>
        ) : (
          <form action={signIn}>
            <label>
              E-mail
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <button className="button primary">Enviar ligação de acesso</button>
          </form>
        )}
        {auth === 'sent' && (
          <p role="status">
            Se o endereço estiver autorizado, receberá uma ligação por e-mail.
          </p>
        )}
        {auth === 'expired' && (
          <p role="alert">
            A ligação é inválida ou expirou. Peça uma nova ligação.
          </p>
        )}
        {process.env.RADAR_DEMO === '1' && (
          <a className="text-link" href="/demo">
            Abrir demonstração com dados fictícios
          </a>
        )}
      </section>
    </main>
  );
}
