import { context, dataset } from '@/lib/server';
import { mutation, readJson } from '@/lib/validation';
export async function GET() {
  const ctx = await context();
  if (!ctx?.workspace)
    return Response.json(
      { error: 'Acesso reservado aos membros.' },
      { status: 401 },
    );
  return Response.json(await dataset(ctx), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  try {
    if (!origin || new URL(origin).host !== host)
      throw new Error('invalid origin');
  } catch {
    return Response.json({ error: 'Origem inválida.' }, { status: 403 });
  }
  const ctx = await context();
  if (!ctx?.workspace)
    return Response.json(
      { error: 'Acesso reservado aos membros.' },
      { status: 401 },
    );
  let input;
  try {
    input = mutation.safeParse(await readJson(request));
  } catch {
    return Response.json(
      { error: 'JSON inválido ou superior a 512 KiB.' },
      { status: 400 },
    );
  }
  if (!input.success)
    return Response.json(
      {
        error: input.error.issues
          .map((i) => [i.path.join('.'), i.message].join(' · '))
          .join('\n'),
      },
      { status: 400 },
    );
  const { data, error } = await ctx.db.rpc('radar_mutate', {
    w: ctx.workspace.id,
    payload: input.data,
  });
  if (data?.limited)
    return Response.json(
      { error: 'Limite atingido. Tente novamente dentro de um minuto.' },
      { status: 429 },
    );
  if (data?.conflict)
    return Response.json(
      { error: 'Este identificador já foi usado para outro conteúdo.' },
      { status: 409 },
    );
  if (data?.missing)
    return Response.json(
      { error: 'O registo já não está disponível.' },
      { status: 404 },
    );
  if (error)
    return Response.json(
      { error: 'Não foi possível guardar a alteração.' },
      { status: 400 },
    );
  return Response.json(data);
}
