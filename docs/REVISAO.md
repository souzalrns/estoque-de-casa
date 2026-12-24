# Revisão do código anterior

Lidos na íntegra: a versão inicial (`main`) e o pull request #1, do servidor próprio.

## Erros corrigidos

| Gravidade | Problema | Correção |
|---|---|---|
| Alta | No servidor próprio não era possível entrar a partir de um navegador real: a política `no-referrer` fazia o formulário chegar sem origem e ser recusado | Política `same-origin`, com teste no navegador |
| Alta | Duas pessoas a usar a app ao mesmo tempo obrigavam a deitar fora a versão inteira de uma delas | Junção automática; só pergunta pelo dado em que as duas mexeram |
| Alta | Dados locais estragados eram substituídos por uma casa vazia | Ficam guardados à parte e prevalece o servidor |
| Média | Trocar para uma unidade sem conversão mantinha o número sem avisar (3 un passavam a 3 g) | Aviso na ficha para conferir as quantidades |
| Média | Quantidades muito pequenas podiam passar a zero numa receita e bloquear a sincronização sem explicação | As receitas guardam a sua própria unidade; dados recusados têm mensagem própria |
| Média | O modo de preparo podia passar do limite do servidor e bloquear a sincronização | Limite aplicado ao escrever |
| Média | Dois separadores do mesmo navegador apagavam alterações um do outro | O segundo separador atualiza-se |
| Média | Se a base do servidor fosse reposta vazia, a app não voltava a enviar | Envia o que tem |
| Baixa | "500 g de arroz" criava o produto "de arroz" | A importação ignora a preposição e aceita unidades por extenso |
| Baixa | A cada 30 segundos a casa inteira era descarregada | Só a revisão, e só com a app visível |
| Baixa | Servidor próprio permitia scripts dentro da página | Só ficheiros próprios |

## Acrescentado

- Botões − e + em cada produto: baixar o estoque é um toque.
- Editar nome, apagar produto e apagar loja.
- Desfazer a última alteração.
- Modo escuro, avisos em vez de janelas do navegador, folhas de edição em vez de formulários sempre abertos.
- Copiar os dados, além de exportar.

## Não verificado

- iPhone e Android reais.
- A publicação no ChatGPT Sites, feita fora deste repositório.
- Contas e convites contra um projeto Supabase verdadeiro.
- Teste de intrusão por uma empresa externa, recomendado antes de abrir a clientes.
