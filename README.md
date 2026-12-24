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
