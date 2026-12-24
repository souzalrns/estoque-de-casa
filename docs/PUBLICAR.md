# Ligar o Supabase e publicar

Nada disto é preciso para usar a app em casa. Os passos com custo estão assinalados.

## 1. Supabase

O plano grátis admite dois projetos ativos e suspende os que ficam parados uma semana. É preciso uma vaga livre ou um plano pago.

1. Criar um projeto novo, só para esta app, numa região da União Europeia.
2. Aplicar `supabase/migrations`.
3. Em Auth, exigir senhas de pelo menos 10 caracteres.
4. Definir um serviço de envio de e-mail próprio. O que vem incluído serve só para testes.
5. Copiar o endereço e a chave **publicável** para `.env.local`, como em `.env.example`, e voltar a construir.
6. Confirmar com duas contas em casas diferentes que nenhuma vê a outra.

Falta programar antes de abrir ao público: recuperar a senha por e-mail, que depende do passo 4.

## 2. Site

Qualquer alojamento de ficheiros serve `dist/web`. O plano grátis do Vercel só permite uso pessoal: vender exige um plano pago (**custo**).

## 3. Lojas

| | Google Play | App Store |
|---|---|---|
| Conta (**custo**) | 25 dólares, uma vez | 99 dólares por ano |
| Construção | `android/`, com Android Studio | `ios/`, com um Mac e Xcode |
| Antes de publicar | Conta pessoal nova: 12 testadores durante 14 dias seguidos | Revisão da Apple |

Falta em ambas: política de privacidade publicada, declaração dos dados recolhidos, imagens da loja e assinatura das versões. Apagar a conta dentro da app já está programado.

O identificador `com.souzalrns.estoquedecasa` fica definitivo na primeira publicação.

## 4. Antes de abrir a clientes

- Teste de intrusão por uma empresa externa (**custo**).
- Decidir se o código continua público.
- Cópias de segurança automáticas da base de dados.
