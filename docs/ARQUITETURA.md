# Arquitetura

```
src/domain     regras do estoque, sem interface nem rede
src/sync       sincronização e os três destinos possíveis
src/platform   diferenças entre navegador e app nativa
src/ui         interface React
shared         validação usada pela app e pelos servidores
worker         API para o ChatGPT Sites (D1)
standalone     servidor próprio (SQLite e senha da casa)
supabase       tabelas, permissões e funções
android, ios   projetos nativos do Capacitor
```

## Regras do produto

- O ideal é opcional. Sem ideal, um produto só entra na lista por uma refeição ou à mão.
- Comprar = o maior entre o que falta para o ideal e o que falta para as refeições do menu. Não se somam: o que chega em casa não vai para a lista.
- Em unidades, uma embalagem aberta conta como uma até acabar, e compra-se sempre inteira.
- Uma quantidade posta à mão manda até à compra ou até se voltar ao automático. A ficha mostra sempre qual seria o valor automático.
- O menu mostra os próximos 10 dias. As contas seguem a ordem dos dias: o que uma refeição gasta não conta para a seguinte (`menuStatus`).
- Pôr no menu não gasta estoque. Finalizar a compra acrescenta. Cozinhei desconta.
- Só há conversão dentro da mesma grandeza (g e kg, ml e lt). Nunca se adivinha o peso de uma embalagem.
- Uma compra parcial deixa o resto na lista.

## Sincronização

O estado é um documento com número de revisão. O servidor só grava se a revisão ainda for a última.

1. A app pergunta a revisão. Se nada mudou, não recebe os dados outra vez.
2. Se outro aparelho gravou, compara três versões: a última comum, a daqui e a do servidor.
3. Alterações em dados diferentes juntam-se. Alterações ao mesmo dado são mostradas e a pessoa escolhe só essas.
4. Duas baixas iguais do mesmo produto também perguntam: podem ser dois consumos ou a mesma contagem.

Dados locais ilegíveis são postos de lado e nunca substituem os do servidor. As chaves do armazenamento local são as da primeira versão, para não perder o que já lá está.

## Limites conhecidos

- Cada casa tem até 1 MB, o que dá para milhares de produtos.
- Não há histórico de consumo nem datas de validade.
- Uma pessoa pertence a uma só casa.
