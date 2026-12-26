import { useRef, useState } from 'react';
import { account, engine, say, standalone, useView } from '../app';
import { normalize } from '../domain/normalize';
import type { Snapshot } from '../domain/types';
import { localDate } from '../domain/stock';
import { MAX_BYTES } from '../../shared/snapshot.mjs';
import { saveFile } from '../platform/files';
import { isNative } from '../platform/storage';
import type { SyncStatus } from '../sync/engine';
import { supabaseConfigured } from '../sync/supabase';
import { AccountCard } from './Account';
import { Confirm, Field, plural, Sheet } from './kit';

const DETAIL: Record<SyncStatus, string> = {
  device: 'Os dados estão guardados só neste aparelho.',
  pending: 'Há alterações por enviar. Seguem sozinhas.',
  syncing: 'A sincronizar…',
  saved: 'Está tudo guardado na casa partilhada.',
  offline: 'Sem ligação. As alterações ficam aqui e seguem quando a internet voltar.',
  conflict: 'Falta escolher uma versão, no aviso no topo.',
  auth: 'A sessão terminou. Entre de novo para sincronizar. Nada se perdeu neste aparelho.',
  error: 'O servidor não respondeu. As alterações estão guardadas aqui e a app volta a tentar.',
  rejected: 'O servidor recusou os dados. Exporte uma cópia antes de continuar.',
  'too-big': 'A casa passou do limite de 1 MB. Apague receitas ou produtos que já não usa.',
};

export function Home() {
  const { state, status } = useView();
  const who = account.use();
  const file = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Snapshot | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [pasted, setPasted] = useState('');
  const [leaving, setLeaving] = useState(false);
  const text = () => JSON.stringify(engine.getView().state, null, 2);

  const read = (content: string) => {
    try {
      const data = content.length <= MAX_BYTES * 1.5 ? normalize(JSON.parse(content)) : null;
      if (!data) throw new Error();
      setRestoring(false);
      setPasted('');
      setBackup(data);
    } catch {
      say('Isto não é uma cópia do Estoque de Casa.', { error: true });
    }
  };
  const logout = async () => {
    try {
      const r = await fetch('./logout', { method: 'POST', credentials: 'same-origin' });
      if (!r.ok) throw new Error();
      await engine.clear();
      if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('estoque-casa-shell-')) await caches.delete(k);
      await (await navigator.serviceWorker?.getRegistration('./'))?.unregister();
      location.assign('./login');
    } catch {
      say('Não foi possível terminar a sessão. Nada foi apagado.', { error: true });
    }
  };
  return (
    <>
      <h1>Casa</h1>
      {supabaseConfigured && <AccountCard />}
      <section className="card">
        <h2>Sincronização</h2>
        <p role="status">{DETAIL[status]}</p>
        {status === 'auth' && !supabaseConfigured ? (
          <button type="button" className="primary wide" onClick={() => (standalone ? location.assign('./login') : location.reload())}>
            Entrar de novo
          </button>
        ) : (
          status !== 'device' && (
            <button type="button" className="wide" disabled={status === 'syncing' || status === 'conflict'} onClick={() => void engine.sync()}>
              Sincronizar agora
            </button>
          )
        )}
        {status === 'device' && !supabaseConfigured && <p className="muted">A partilha entre aparelhos ainda não está ligada nesta versão.</p>}
        {status === 'device' && supabaseConfigured && who !== undefined && !who?.household && <p className="muted">Para partilhar com quem vive consigo, entre na conta acima.</p>}
      </section>
      <section className="card">
        <h2>Cópia de segurança</h2>
        <p>
          {plural(state.items.length, 'produto', 'produtos')}, {plural(state.recipes.length, 'receita', 'receitas')} e {plural(state.meals.length, 'refeição planejada', 'refeições planejadas')}.
        </p>
        <div className="two">
          <button type="button" onClick={() => saveFile(`estoque-de-casa-${localDate()}.json`, text()).catch(() => say('Não foi possível guardar o ficheiro.', { error: true }))}>
            Exportar
          </button>
          <button type="button" onClick={() => setRestoring(true)}>
            Restaurar
          </button>
          <button type="button" onClick={() => navigator.clipboard.writeText(text()).then(() => say('Cópia pronta para colar.'), () => say('O aparelho não deixou copiar.', { error: true }))}>
            Copiar
          </button>
        </div>
      </section>
      {!isNative && !matchMedia('(display-mode: standalone)').matches && (
        <section className="card">
          <h2>Pôr no ecrã do telemóvel</h2>
          <p>iPhone: no Safari, Partilhar e depois Adicionar ao ecrã principal.</p>
          <p>Android: no menu do Chrome, Instalar aplicação.</p>
        </section>
      )}
      {standalone && (
        <button type="button" className="danger wide" onClick={() => (engine.dirty ? say('Há alterações por enviar. Sincronize antes de sair.', { error: true }) : setLeaving(true))}>
          Terminar sessão neste aparelho
        </button>
      )}
      <p className="muted version">Versão {__APP_VERSION__}</p>
      {restoring && (
        <Sheet title="Restaurar uma cópia" onClose={() => setRestoring(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              read(pasted);
            }}
          >
            <Field label="Cole aqui os dados copiados" hint="Na outra versão: Casa, depois Copiar.">
              <textarea rows={6} required value={pasted} onChange={(e) => setPasted(e.target.value)} />
            </Field>
            <div className="two">
              <button type="button" onClick={() => file.current?.click()}>
                Escolher ficheiro
              </button>
              <button className="primary">Continuar</button>
            </div>
          </form>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Ficheiro da cópia de segurança"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) void chosen.text().then(read);
            e.target.value = '';
          }}
        />
        </Sheet>
      )}
      {backup && (
        <Confirm
          title="Restaurar esta cópia?"
          text={`Tem ${plural(backup.items.length, 'produto', 'produtos')} e ${plural(backup.recipes.length, 'receita', 'receitas')}. Substitui os dados atuais da casa.`}
          action="Restaurar"
          onClose={() => setBackup(null)}
          onYes={() => {
            engine.commit(backup);
            say('Cópia restaurada.');
          }}
        />
      )}
      {leaving && <Confirm title="Terminar sessão?" text="A cópia guardada neste aparelho é apagada. A casa partilhada não muda." action="Terminar" onClose={() => setLeaving(false)} onYes={() => void logout()} />}
    </>
  );
}
