# Estoque de Casa

PWA mobile-first de gestão doméstica de alimentos, compras e receitas. Português.

## Executar e testar
Node.js 22+ (recomendado 24).
`npm test`: motor de estoque/receitas e API SQLite.
`npm run build`: cria Worker ESM standalone em dist/server/index.js.
Não há dependências npm. A UI está em public/index.html. O service worker e o manifesto PWA estão em public/.
A persistência de produção é Cloudflare D1 gerenciada pelo ChatGPT Sites; migração em drizzle/.
O limite de um snapshot é 1 MB. O backend usa identidade autenticada do Sites e revisão otimista.

## Regras
- Ideal opcional; não classificar produtos como habituais ou ocasionais.
- Reposição = max(0, ideal + ingredientes de refeições planejadas - estoque).
- Ajustes manuais são explícitos e podem voltar ao automático.
- Ingredientes novos entram com ideal vazio e quantidade atual zero.
- Planejar não consome estoque; finalizar compras acrescenta; marcar Cozinhei desconta.
- Conversões físicas apenas dentro da mesma dimensão; nenhuma equivalência embalagem/massa presumida.
- Uma casa por Site privado. Todos os visitantes autorizados partilham a mesma casa; não tornar público.
- Offline: alterações locais são persistidas e sincronizadas; conflito de revisão exige escolha explícita.
- Importação de ingredientes é um parser de texto estruturado com conferência; sem IA externa, sem scraping.

## Colaboração com Claude
Este código é o projeto existente, não criar outro do zero. O Site permanece no endereço:
(endereço privado, não publicado)
Repositório público: souzalrns/estoque-de-casa.
Não publicar dados pessoais, ficheiros de backup, segredos ou chaves. A implantação no Sites usa a integração nativa do ChatGPT; o README não contém credenciais.
Trabalhar em branches e PRs prontos para revisão. Antes de merge: npm test, npm run build, validação do fluxo no navegador e teste iOS/Android. Não substituir automaticamente a versão live nem alterar acesso.

## Alternativa independente do ChatGPT Sites (standalone)

A mesma PWA pode funcionar num servidor Node.js comum, sem login ChatGPT, D1,
Supabase, Vercel ou dependências npm. A camada standalone reutiliza a API de
estoque e as validações já existentes. SQLite persiste o snapshot em disco e a
revisão impede a sobrescrita silenciosa de alterações de outro dispositivo.

### Executar localmente (Node 24 recomendado)

Em Bash, defina uma senha aleatória única e guarde-a num gestor de senhas; não a
grave no código nem a envie ao GitHub. Por exemplo, gere uma com
`openssl rand -base64 32` e introduza-a com:

```sh
read -rsp 'Senha da casa: ' ESTOQUE_PASSWORD; echo
export ESTOQUE_PASSWORD
npm start
```

Abra http://127.0.0.1:8787 e entre com essa senha. A base de dados é criada em
`data/estoque.sqlite` (ignorada pelo Git). Use a mesma instância e senha em todos
os dispositivos; não use cópias independentes do servidor.

### Acesso remoto e instalação PWA

- Pode executar num computador/servidor próprio já disponível. Para acesso no
  telemóvel use um endereço HTTPS válido com proxy reverso configurado; HTTP
  remoto é recusado. Não exponha a porta diretamente à internet.
- Configure `ESTOQUE_ORIGIN=https://SEU-DOMINIO` (sem barra final),
  `ESTOQUE_HOST=127.0.0.1`, `ESTOQUE_PORT=8787`, e encaminhe via proxy HTTPS.
  O domínio é um placeholder; não foi adquirido ou configurado nenhum serviço.
- Para execução em contentor com proxy HTTPS na mesma rede privada,
  `ESTOQUE_HOST=0.0.0.0` é permitido somente com origem HTTPS e deve permanecer
  interno. Use um volume persistente para `ESTOQUE_DB` (caminho absoluto).
  Não use alojamento serverless com disco temporário.
- Sessão familiar única com cookie HttpOnly, SameSite=Strict e Secure em HTTPS,
  expiração de sete dias, limite de tentativas e proteção da API por origem.
  Trocar a senha invalida sessões existentes. O modo não cria contas individuais.
- Offline: aplicação e dados locais permanecem no dispositivo; não use num
  equipamento público. Ao sair, a aplicação limpa o cache e cópia local após
  confirmar que não há alterações pendentes. Guarde um backup antes de o fazer.
- Migração: exporte um JSON em Minha casa no Site atual e restaure no novo
  endereço. Não copie cookies nem ficheiros privados para o repositório.
  Uma mudança de origem cria armazenamento local independente.
- Faça cópia de segurança regular através de Minha casa. Para backup SQLite
  direto, pare o servidor antes de copiar a base e respetivos ficheiros WAL/SHM.
- O deploy ChatGPT Sites continua a usar `npm run build` com a identidade original
  configurada apenas localmente. Não preencher `.openai/hosting.json` no GitHub.

### Estado da validação

`npm test`: motor de reposição e receitas, API D1 simulada com SQLite, autenticação
standalone, rejeição de identidade de rede falsificada, CSRF, conflito de revisão,
dois clientes, e persistência através de reinício. `npm run build` continua a
gerar o artefacto do Sites. A confirmação de instalação, offline e sincronização
em iPhone/Android reais é uma etapa de aceitação antes de publicar uma nova versão.
