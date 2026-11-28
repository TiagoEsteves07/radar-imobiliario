import { timingSafeEqual, createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { batch, id, readJson } from '@/lib/validation';
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const workspace = process.env.RADAR_INGEST_WORKSPACE_ID;
  const fingerprint = process.env.RADAR_INGEST_TOKEN_SHA256;
  if (
    !url ||
    !key ||
    !id.safeParse(workspace).success ||
    !fingerprint ||
    !/^[0-9a-f]{64}$/i.test(fingerprint)
  )
    return new Response(null, { status: 404 });
  const bearer = request.headers
    .get('authorization')
    ?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (
    !bearer ||
    !timingSafeEqual(
      createHash('sha256').update(bearer).digest(),
      Buffer.from(fingerprint, 'hex'),
    )
  )
    return new Response(null, { status: 401 });
  let input;
  try {
    input = batch.safeParse(await readJson(request));
  } catch {
    return Response.json(
      { error: 'JSON inválido ou superior a 512 KiB.' },
      { status: 400 },
    );
  }
  if (!input.success)
    return Response.json({ error: input.error.issues }, { status: 400 });
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc('radar_ingest', {
    w: workspace,
    payload: input.data,
  });
  if (error)
    return Response.json(
      { error: 'Não foi possível importar.' },
      { status: 500 },
    );
  if (data.limited)
    return Response.json(
      { error: 'Limite atingido.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  if (data.conflict)
    return Response.json(
      { error: 'runId já usado para outro conteúdo.' },
      { status: 409 },
    );
  return Response.json(data);
}
