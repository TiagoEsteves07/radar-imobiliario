# Radar Imobiliário

Aplicação privada para procurar terrenos e apartamentos em conjunto. Inclui Board, lista, fichas, Dashboard, mapa, comparador e importação manual. A demonstração usa imóveis e imagens fictícios e funciona sem conta.

## Executar localmente

Requisitos de Node.js 22 ou 24 e npm compatível com o lockfile. Use Node 24 para reproduzir a verificação de CI.

~~~sh
npm ci
cp .env.example .env.local
RADAR_DEMO=1 npm run dev
~~~

Abra http://localhost:3000/demo. O modo de demonstração é só de leitura e exige a variável explícita RADAR_DEMO=1. A raiz abre o espaço real após configurar o Supabase. Os registos fictícios ficam disponíveis no código e no ficheiro de importação de exemplo.

## Configurar Supabase e criar as duas contas

1. Crie um projeto dedicado ao Radar numa organização e região à sua escolha. Ative a Data API para o esquema public. Na consola SQL, execute [a migração](supabase/migrations/20261128115649_radar.sql) uma vez. Em alternativa, faça a ligação ao projeto com a CLI e envie a migração com o comando de push da versão em uso. Em Docker local, use npm exec --package=supabase@2.99.0 -- supabase start e obtenha a URL e a chave pública em supabase status.
2. Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY em .env.local ou no ambiente Vercel. A chave anon também funciona no ambiente local. Para o fluxo manual bastam estas duas variáveis.
3. Em Auth, ative o fornecedor de e-mail e desative novos registos e sessões anónimas. Defina Site URL como a origem exata da aplicação. Para testes de e-mail locais use http://127.0.0.1:3000 e abra a aplicação nessa mesma origem.
4. Em Authentication → Users, crie as duas contas por administração com e-mail e palavra-passe. Pode também usar a API administrativa de Supabase Auth para as criar. Se as contas tiverem sido registadas com confirmação de e-mail, cada pessoa deve confirmar o endereço antes de entrar.
5. Copie os UUID das duas contas e associe-os no SQL abaixo. Depois de ativadas, as contas entram no Radar com e-mail e palavra-passe. Os clientes não têm permissão para atribuir membros ou papéis.

~~~sql
begin;
with workspace as (
  insert into public.workspaces(name) values ('Procura partilhada') returning id
)
insert into public.workspace_members(workspace_id,user_id,role,display_name)
select workspace.id, people.user_id, people.role, people.display_name
from workspace
cross join (values
  ('UUID-DO-PRIMEIRO-UTILIZADOR'::uuid, 'owner', 'Nome da primeira pessoa'),
  ('UUID-DO-SEGUNDO-UTILIZADOR'::uuid, 'member', 'Nome da segunda pessoa')
) as people(user_id,role,display_name);
commit;
~~~

Anote o UUID do espaço se pretender configurar o endpoint. A aplicação abre o primeiro espaço associado à conta, por data de criação. A interface mostra os membros e os seus papéis. As alterações de membros são efetuadas na administração Supabase.

## Alojamento no Vercel

1. Crie um repositório GitHub privado e envie o conteúdo desta pasta. O pipeline de verificação está em .github/workflows/verify.yml.
2. Importe o repositório no Vercel com preset Next.js, Node 24 e a pasta da aplicação como Root Directory. Configure as duas variáveis públicas e mantenha RADAR_DEMO desativado em produção. O objetivo de 0 €/mês depende da elegibilidade e dos limites dos planos Vercel Hobby e Supabase Free.
3. Depois de obter a URL HTTPS, aplique os passos de Auth da secção anterior a essa origem. Verifique com cada conta autorizada e numa sessão anónima. Abra a mesma ficha em ambas, teste uma alteração e atualize o quadro na outra sessão. Verifique também uma importação com os dados fictícios num ambiente de teste.
4. O ficheiro .env.local, a chave privada, o token de integração e os dumps ficam fora do repositório. Use as variáveis privadas do Vercel e as permissões da organização.

## Importação manual e contrato

Abra **Configurações → Importar JSON**, carregue ou cole o JSON, valide a pré-visualização e confirme. Para um primeiro ensaio isolado, use [o exemplo fictício](examples/importacao-ficticia.json). O contrato v1 aceita 512 KiB por pedido, até 100 registos e até 100 erros de fonte. Use runId estável ao repetir a entrega, datas ISO 8601 com fuso e montantes inteiros em cêntimos. Um erro de fonte tem a forma {"source":"portal","message":"Indisponível"}. Use items vazio para registar uma execução que só produziu erros.

Cada anúncio exige source, url HTTP(S), type (land ou apartment), title e location. externalId é a chave estável quando a fonte a fornece. Preencha as áreas compatíveis com o tipo, coordenadas apenas quando conhecidas e approximate quando necessário. priceCents, áreas, score e outras observações admitem um valor desconhecido. Omissões preservam observações anteriores, enquanto null é um valor desconhecido explícito. availability aceita unknown, available e unavailable. Para indisponibilidade indique evidence. Importações não transferem fotografias. Na ficha, introduza URLs de fotografias cuja utilização esteja autorizada.

Pode enviar evidence, pros, cons e analysis, com cobertura e incerteza, e scoreBreakdown (location, value, program, quality, coverage), quando sustentados. A pontuação indicativa aceita 0–100. Os limites por componente são 30, 30, 25 e 15, respetivamente. coverage é uma percentagem. O Radar apresenta evidência, cobertura e avaliação indicativa quando fornecidas pelo produtor dos dados.

O servidor normaliza a URL e usa a transação da base de dados para deduplicar, atualizar observações e preservar as edições manuais e o quadro. O retorno indica created, updated, suppressed, older, priceChanges, possibleDuplicates e sourceErrors. Um replay devolve o resultado guardado com replayed. Reutilizar runId com conteúdo diferente devolve HTTP 409. Correspondências apenas pelo título, zona e tipo ficam assinaladas para avaliação humana.

## Endpoint opcional e automação das 09:30

O POST /api/ingest fica desativado até configurar SUPABASE_SECRET_KEY (chave privada Supabase), RADAR_INGEST_WORKSPACE_ID (UUID do espaço dedicado) e RADAR_INGEST_TOKEN_SHA256 (SHA-256 hexadecimal do token). Use um token aleatório de 32 bytes ou mais, guarde o valor original num gestor de segredos e coloque apenas a impressão digital no servidor.

~~~sh
openssl rand -hex 32
# Calcule o SHA-256 do token exato, sem quebra de linha.
printf '%s' "$RADAR_TOKEN" | openssl dgst -sha256
curl --fail-with-body -X POST "$RADAR_ORIGIN/api/ingest" \
  -H "Authorization: Bearer $RADAR_TOKEN" \
  -H 'Content-Type: application/json' \
  --data-binary @examples/importacao-ficticia.json
~~~

Execute esse teste num projeto de ensaio e repita o mesmo pedido para verificar replay. A credencial fica vinculada à ingestão de um espaço configurado no servidor e permite até dez pedidos válidos por minuto. Para revogar, remova a impressão digital e faça novo deploy. Para rodar, substitua a impressão digital no servidor e o token no emissor. Nunca entregue a chave Supabase ao emissor.

### Importação automática

Há dois modos de enviar o contrato JSON v1. Em ambos, mantenha o mesmo runId e o mesmo conteúdo se repetir uma execução. Os dados só são enviados após passarem a validação local e o processo confirma o resultado devolvido pelo Radar.

- **Tarefa das 09:30 com ambiente de execução.** Quando a pesquisa terminar, grave o resultado v1 num ficheiro local e execute o comando abaixo num ambiente com acesso ao código e ao token RADAR_INGEST_TOKEN através de um gestor de segredos. Defina RADAR_ORIGIN como a origem HTTPS do Radar. A tarefa mantém a pesquisa e o relatório atuais. O token deve ficar fora das instruções da tarefa.
- **GitHub Actions com fonte HTTPS.** Quando um fornecedor autorizado já publicar um JSON v1, configure RADAR_FEED_URL e RADAR_INGEST_TOKEN como segredos do GitHub Actions. Adicione RADAR_FEED_TOKEN se a leitura da fonte exigir um token Bearer. Defina RADAR_ORIGIN como variável do repositório. Só depois configure RADAR_AUTO_IMPORT_ENABLED=true e faça um ensaio por Run workflow. O workflow escolhe o horário das 09:30 de Lisboa ao longo do ano. A execução pode atrasar-se conforme a disponibilidade dos runners do GitHub.

~~~sh
npm ci
node --import tsx scripts/import-feed.ts /caminho/resultado.json
~~~

O GitHub Actions consome um resultado já produzido. Para a tarefa do ChatGPT entregar diretamente, é necessário um ambiente que lhe disponibilize o comando, acesso HTTPS e o segredo. Para o workflow GitHub, é necessário um URL HTTPS de uma fonte que produza o JSON v1. As fontes devem permitir o acesso automatizado. Verifique o primeiro envio em Configurações → Integração Radar antes de considerar a ligação ativa.

## Backup e recuperação

- Em Configurações, exporte CSV para análise e JSON para consultar ou preservar os registos ao nível da aplicação. O export inclui os valores manuais, observações, interações, preços, anúncios e atividade. O importador de anúncios aceita o contrato v1 de ingestão, que difere do formato da exportação completa.
- Para uma recuperação integral, faça um dump regular do esquema public e dos dados da aplicação com as ferramentas oficiais de backup Supabase ou pg_dump. Inclua também radar_private se quiser preservar os contadores de limitação. Guarde os ficheiros cifrados num local privado e teste a recuperação num projeto separado.
- Restaure sobre uma base dedicada e compatível. Inspecione os UUID de Auth antes de restaurar workspace_members. Use a estratégia de migração oficial do Supabase para preservar as contas, ou convide novamente os utilizadores e mapeie os UUID antes de restaurar membros. Verifique workspace_members, contagens, amostras de histórico, acesso anónimo e acesso cruzado antes de apontar a produção para o projeto restaurado.
- Mudar de projeto exige atualizar URL, chaves, Site URL, remetente de e-mail, configuração da automação e UUID de integração. Os dados em produção não foram criados neste trabalho.

Exemplo de cópia lógica da aplicação, com uma ligação administrativa direta ou em modo sessão. Após recriar o esquema pela migração e preparar as contas de Auth no destino, restaure os dados numa base de ensaio vazia. Use versões do cliente PostgreSQL compatíveis com os servidores de origem e destino.

~~~sh
pg_dump --dbname="$RADAR_DB_URL" --schema=public --data-only --format=custom --file=radar.dump
pg_restore --list radar.dump
pg_restore --dbname="$RADAR_RESTORE_DB_URL" --data-only --single-transaction --exit-on-error radar.dump
~~~

## Verificação

~~~sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
~~~

Os testes SQL aplicam a migração num PostgreSQL embutido (PGlite) com papéis e identidades fictícias. Verificam isolamento, escrita autorizada, idempotência, preços e preservação de estado e notas. Os testes Playwright usam a demonstração e verificam o quadro a 390, 768 e 1440 px, os estados vazios, filtros, teclado, toque, persistência do tema, pré-visualização e comparação. Pode usar PLAYWRIGHT_CHROMIUM_EXECUTABLE com um Chromium já instalado.

Para a suite autenticada, inicie o Supabase local num projeto de testes, exporte NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY com as chaves **locais** e execute npm run test:e2e:live após o build. A suite usa três contas @example.com, dois espaços isolados e convites gerados pela API administrativa. Verifica a aceitação dos convites, o estado partilhado, movimentos por teclado e toque, importações, histórico e notas. Com os parâmetros do endpoint e RADAR_TEST_TOKEN definidos para o espaço de teste, verifica também chamadas concorrentes ao endpoint. A suite remove os registos que cria. A expedição de convites por SMTP é verificada separadamente após configurar o alojamento.

### Documentação de referência

- [Next.js App Router e Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)
- [Autenticação Supabase em Next.js](https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs)
- [Ligações de acesso por e-mail](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [Row Level Security no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Política de tiles do OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)
- [Deploy Next.js no Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
