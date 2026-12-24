# Servidor próprio

A mesma PWA pode funcionar num servidor Node.js comum, sem login ChatGPT, D1,
Supabase ou Vercel. As dependências npm só servem para construir a interface. A camada standalone reutiliza a API de
estoque e as validações já existentes. SQLite persiste o snapshot em disco e a
revisão impede a sobrescrita silenciosa de alterações de outro dispositivo.

## Executar localmente (Node 24 recomendado)

Em Bash, defina uma senha aleatória única e guarde-a num gestor de senhas; não a
grave no código nem a envie ao GitHub. Por exemplo, gere uma com
`openssl rand -base64 32` e introduza-a com:

```sh
read -rsp 'Senha da casa: ' ESTOQUE_PASSWORD; echo
export ESTOQUE_PASSWORD
npm ci
npm run build:web
npm start
```

Abra http://127.0.0.1:8787 e entre com essa senha. A base de dados é criada em
`data/estoque.sqlite` (ignorada pelo Git). Use a mesma instância e senha em todos
os dispositivos; não use cópias independentes do servidor.

## Acesso remoto e instalação PWA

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
