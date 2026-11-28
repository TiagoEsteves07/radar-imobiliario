import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { batch, readJson } from '../lib/validation';

type ImportOptions = {
  origin: string;
  ingestToken: string;
  feedUrl?: string;
  feedToken?: string;
  file?: string;
};

function httpsUrl(raw: string, name: string) {
  const url = URL.parse(raw);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error(name + ' deve usar HTTPS, sem credenciais ou fragmento no URL.');
  }
  return url;
}

export async function importFeed(options: ImportOptions, fetcher = fetch) {
  const { origin, ingestToken, feedUrl, feedToken, file } = options;
  const destination = httpsUrl(origin, 'RADAR_ORIGIN');
  if (destination.pathname !== '/' || destination.search) {
    throw new Error('RADAR_ORIGIN deve conter apenas a origem do Radar.');
  }
  if (!/^[a-f0-9]{64}$/i.test(ingestToken)) {
    throw new Error('RADAR_INGEST_TOKEN deve conter um token hexadecimal de 32 bytes.');
  }

  let source: Pick<Request, 'body'>;
  if (file) {
    source = { body: Readable.toWeb(createReadStream(file)) as Request['body'] };
  } else {
    const feed = httpsUrl(feedUrl ?? '', 'RADAR_FEED_URL');
    const response = await fetcher(feed, {
      headers: feedToken ? { Authorization: 'Bearer ' + feedToken } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('A fonte devolveu HTTP ' + response.status + '.');
    }
    source = response;
  }

  let parsed;
  try {
    parsed = batch.safeParse(await readJson(source));
  } catch {
    throw new Error('Não foi possível ler o JSON da fonte dentro do limite de 512 KiB.');
  }
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join('.') || 'raiz');
    throw new Error('Dados inválidos em ' + paths.slice(0, 8).join(', ') + '.');
  }

  const payload = JSON.stringify(parsed.data);
  if (Buffer.byteLength(payload) > 524288) {
    throw new Error('O pedido de importação excede 512 KiB.');
  }
  const response = await fetcher(new URL('/api/ingest', destination), {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + ingestToken,
      'Content-Type': 'application/json',
    },
    body: payload,
    redirect: 'error',
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('O Radar devolveu HTTP ' + response.status + '.');
  }
  const result = await readJson(response);
  if (!result || typeof result !== 'object' || !('created' in result) || typeof result.created !== 'number') {
    throw new Error('O Radar devolveu uma resposta sem confirmação de importação.');
  }
  return { created: result.created, replayed: 'replayed' in result && result.replayed === true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  importFeed({
    origin: process.env.RADAR_ORIGIN ?? '',
    ingestToken: process.env.RADAR_INGEST_TOKEN ?? '',
    feedUrl: process.env.RADAR_FEED_URL,
    feedToken: process.env.RADAR_FEED_TOKEN,
    file: process.argv[2],
  })
    .then(({ created, replayed }) => {
      console.log(replayed ? 'Execução já processada.' : 'Importação concluída. Imóveis criados: ' + created + '.');
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error && error.cause === undefined && error.name === 'Error'
        ? error.message
        : 'Falha ao contactar a fonte ou o Radar.');
      process.exitCode = 1;
    });
}
