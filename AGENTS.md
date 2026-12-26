# Regras para quem trabalha neste código (pessoas, Claude ou GPT)

1. Este é o projeto existente. Não recomeçar do zero nem criar um segundo repositório.
2. Um ramo e um pull request por trabalho, aberto já pronto para revisão. Ver primeiro os pull requests abertos, para duas pessoas não mexerem nos mesmos ficheiros.
3. O repositório é **público**: nunca guardar dados pessoais, cópias de segurança, senhas, chaves, o endereço do site privado ou o `project_id` do Sites.
4. Não publicar no Sites, mudar acessos, gastar dinheiro ou contratar serviços sem autorização do dono.
5. Antes do merge: `npm run typecheck`, `npm test`, `npm run test:e2e` e teste num iPhone e num Android reais.
6. Alterações ao estado só em `src/domain`. A interface não calcula quantidades.
7. Mudar o formato dos dados exige atualizar `src/domain/normalize.ts` e `shared/snapshot.mjs`, com um teste que lê o formato antigo.
8. Migrações do Supabase já aplicadas não se editam: cria-se uma nova.
9. Interface em português, botões do mesmo tamanho em duas colunas, conferida a 320 px de largura e em modo escuro.
10. Padrão de tecnologia: app de celular ou de loja faz-se na `fabrica-apps` (Expo), módulo `casa`. Este repositório fica para a versão web, que abre por link. Não acrescentar funções nativas aqui (Capacitor) sem decisão do dono.
11. Correção às contas em `src/domain`: levar também para `src/modulos/casa/dominio` na `fabrica-apps`, com o mesmo teste.
