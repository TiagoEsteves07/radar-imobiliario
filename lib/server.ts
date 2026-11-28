import { config, supabase } from './supabase';
import { initialCriteria, type Dataset } from './model';
export async function context() {
  if (!config()) return null;
  const db = await supabase();
  const { data: user } = await db.auth.getUser();
  if (!user.user) return null;
  const { data: spaces, error } = await db
    .from('workspaces')
    .select('id,name,criteria')
    .order('created_at')
    .limit(1);
  if (error) throw new Error('Não foi possível obter o espaço.');
  return { db, user: user.user, workspace: spaces?.[0] };
}
export async function dataset(
  ctx: NonNullable<Awaited<ReturnType<typeof context>>>,
): Promise<Dataset> {
  const w = ctx.workspace.id;
  async function rows(table: string, order: string) {
    const all = [];
    for (let offset = 0; ; offset += 500) {
      const result = await ctx.db
        .from(table)
        .select('*')
        .eq('workspace_id', w)
        .order(order)
        .range(offset, offset + 499);
      if (result.error)
        throw new Error('Não foi possível obter os dados do espaço.');
      all.push(...result.data);
      if (result.data.length < 500) return all;
    }
  }
  const [properties, prices, entries, listings, activity, members, latest] =
    await Promise.all([
      rows('properties', 'id'),
      rows('price_history', 'id'),
      rows('property_entries', 'id'),
      rows('listings', 'id'),
      rows('activity_log', 'id'),
      rows('workspace_members', 'user_id'),
      ctx.db
        .from('import_runs')
        .select('created_at,result,errors')
        .eq('workspace_id', w)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
  if (latest.error)
    throw new Error('Não foi possível obter o histórico de importação.');
  return {
    properties,
    prices,
    entries,
    listings,
    activity,
    criteria: ctx.workspace.criteria || initialCriteria,
    members,
    latest: latest.data as Dataset['latest'],
  };
}
