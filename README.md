# Estoque de Casa

Estoque da casa, lista de compras que se faz sozinha, receitas e menu. Um só código para site, iPhone e Android.

Quando um produto baixa do que se quer ter em casa, entra na lista de compras. Ao finalizar a compra, volta ao estoque.

## Usar e testar

Precisa de Node.js 24.

| Para | Comando |
|---|---|
| Instalar | `npm ci` |
| Desenvolver | `npm run dev` |
| Testar tudo | `npm test` e depois `npm run test:e2e` |
| Preparar para o ChatGPT Sites | `npm run build` (resultado em `dist/server/index.js`) |
| Servidor próprio | `npm run build:web` e `npm start` |
| Atualizar as apps nativas | `npm run native` |

## Onde ficam os dados

A app funciona sempre no aparelho, mesmo sem internet. A partilha entre aparelhos depende de onde está alojada:

| Onde | Partilha | Estado |
|---|---|---|
| ChatGPT Sites | Base D1 do Sites, com o login do ChatGPT | Compatível com a versão que está no ar. Nada foi publicado |
| Servidor próprio | SQLite, uma senha por casa | Pronto e testado no navegador |
| Supabase | Conta por pessoa, casas separadas, convite por código | Programado e testado numa base local. Falta um projeto Supabase |
| Só ficheiros | Nenhuma, só no aparelho | Pronto |

Quando dois aparelhos mudam coisas diferentes, as alterações juntam-se. Só se mudarem o mesmo dado é que a app pergunta.

## Documentos

- [Arquitetura e regras](docs/ARQUITETURA.md)
- [Revisão do código anterior](docs/REVISAO.md)
- [Servidor próprio](docs/SERVIDOR-PROPRIO.md)
- [Ligar o Supabase e publicar nas lojas](docs/PUBLICAR.md)
- [Regras para quem trabalha no código](AGENTS.md)
