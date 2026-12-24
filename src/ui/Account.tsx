import { useState, type FormEvent } from 'react';
import { account, engine, refreshAccount, say } from '../app';
import { storage } from '../platform/storage';
import * as remote from '../sync/supabase';
import { Confirm, Field, Options, Text } from './kit';

type Client = Awaited<ReturnType<typeof remote.connect>>;

/** Conta, casa partilhada e convite. Só aparece quando o Supabase está configurado. */
export function AccountCard() {
  const who = account.use();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [house, setHouse] = useState<'new' | 'join'>('new');
  const [name, setName] = useState('A nossa casa');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [ask, setAsk] = useState<'out' | 'leave' | 'delete' | null>(null);

  const run = async (work: (c: Client) => Promise<unknown>) => {
    setBusy(true);
    try {
      await work(await remote.connect(storage));
    } catch (e) {
      say(remote.friendly(e), { error: true });
    } finally {
      setBusy(false);
    }
  };
  const submit = (work: (c: Client) => Promise<unknown>) => (e: FormEvent) => {
    e.preventDefault();
    void run(work);
  };
  /** Só apaga a cópia local depois de o servidor confirmar. */
  const exit = async (work: (c: Client) => Promise<unknown>, c: Client) => {
    await work(c);
    await engine.clear();
    setInvite('');
    await refreshAccount();
  };

  if (who === undefined) return <section className="card">A verificar a conta…</section>;
  if (!who)
    return (
      <section className="card">
        <h2>Partilhar a casa</h2>
        <p>Entre para usar o mesmo estoque em vários aparelhos. Sem conta, a app continua a funcionar só aqui.</p>
        <Options
          label="Conta"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'in', label: 'Já tenho conta' },
            { value: 'up', label: 'Criar conta' },
          ]}
        />
        <form
          onSubmit={submit(async (c) => {
            if (mode === 'in') await remote.signIn(c, email.trim(), password);
            else if (!(await remote.signUp(c, email.trim(), password))) {
              setPassword('');
              setMode('in');
              return say('Confirme o e-mail que lhe enviámos e depois entre.');
            }
            setPassword('');
            await refreshAccount();
          })}
        >
          <Field label="E-mail">
            <Text type="email" autoComplete="email" value={email} onChange={setEmail} required />
          </Field>
          <Field label="Senha" hint={mode === 'up' ? 'Pelo menos 10 caracteres.' : undefined}>
            <Text type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={mode === 'up' ? 10 : undefined} value={password} onChange={setPassword} required />
          </Field>
          <button className="primary wide" disabled={busy}>
            {mode === 'in' ? 'Entrar' : 'Criar conta'}
          </button>
        </form>
      </section>
    );
  return (
    <section className="card">
      <h2>{who.household?.name ?? 'Escolha a casa'}</h2>
      <p className="muted">{who.email}</p>
      {who.household ? (
        <>
          {invite ? (
            <p className="code">
              <strong>{invite}</strong>
              <small>Dê este código a quem vive consigo. Serve uma vez, durante 48 horas.</small>
            </p>
          ) : (
            <button type="button" className="primary wide" disabled={busy} onClick={() => void run(async (c) => setInvite(await remote.createInvite(c)))}>
              Convidar alguém
            </button>
          )}
          <div className="two">
            <button type="button" onClick={() => (engine.dirty ? say('Há alterações por enviar. Sincronize antes de sair.', { error: true }) : setAsk('out'))}>
              Terminar sessão
            </button>
            <button type="button" className="danger" onClick={() => setAsk('leave')}>
              Sair da casa
            </button>
          </div>
        </>
      ) : (
        <>
          <Options
            label="Casa"
            value={house}
            onChange={setHouse}
            options={[
              { value: 'new', label: 'Criar uma casa' },
              { value: 'join', label: 'Tenho um código' },
            ]}
          />
          <form
            onSubmit={submit(async (c) => {
              await (house === 'new' ? remote.createHousehold(c, name) : remote.joinHousehold(c, code));
              await refreshAccount();
            })}
          >
            {house === 'new' ? (
              <Field label="Nome da casa">
                <Text value={name} onChange={setName} required maxLength={60} />
              </Field>
            ) : (
              <Field label="Código do convite">
                <Text value={code} onChange={setCode} required maxLength={20} autoCapitalize="characters" placeholder="0000-0000-0000" />
              </Field>
            )}
            <button className="primary wide" disabled={busy}>
              {house === 'new' ? 'Criar casa' : 'Entrar na casa'}
            </button>
          </form>
          <button type="button" className="wide" onClick={() => setAsk('out')}>
            Terminar sessão
          </button>
        </>
      )}
      <button type="button" className="danger wide" onClick={() => setAsk('delete')}>
        Apagar a minha conta
      </button>
      {ask === 'out' && <Confirm title="Terminar sessão?" text="A cópia guardada neste aparelho é apagada. A casa partilhada não muda." action="Terminar" onClose={() => setAsk(null)} onYes={() => void run((c) => exit(remote.signOut, c))} />}
      {ask === 'leave' && <Confirm title="Sair da casa?" text="Deixa de ver este estoque. Se for a última pessoa, os dados da casa são apagados." action="Sair" onClose={() => setAsk(null)} onYes={() => void run((c) => exit(remote.leaveHousehold, c))} />}
      {ask === 'delete' && (
        <Confirm
          title="Apagar a conta?"
          text="Não dá para desfazer. Se for a única pessoa da casa, o estoque, as receitas e o menu também são apagados."
          action="Apagar conta"
          onClose={() => setAsk(null)}
          onYes={() =>
            void run((c) =>
              exit(async (x) => {
                await remote.deleteAccount(x);
                await remote.signOut(x);
              }, c),
            )
          }
        />
      )}
    </section>
  );
}
