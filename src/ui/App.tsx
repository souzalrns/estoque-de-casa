import { useEffect, useRef, useState } from 'react';
import { engine, useView } from '../app';
import type { SyncStatus } from '../sync/engine';
import { Home } from './Home';
import { Inventory } from './Inventory';
import { Icon, Toast } from './kit';
import { Menu } from './Menu';
import { Recipes } from './Recipes';
import { Shopping } from './Shopping';

const TABS = [
  ['estoque', 'Estoque'],
  ['compras', 'Compras'],
  ['receitas', 'Receitas'],
  ['menu', 'Menu'],
  ['casa', 'Casa'],
] as const;
export type Tab = (typeof TABS)[number][0];

const PILL: Record<SyncStatus, string> = {
  device: 'Só neste aparelho',
  pending: 'Por enviar',
  syncing: 'A sincronizar…',
  saved: 'Sincronizado',
  offline: 'Sem ligação',
  conflict: 'Escolher versão',
  auth: 'Entrar de novo',
  error: 'Sem sincronização',
  rejected: 'Dados recusados',
  'too-big': 'Limite atingido',
};
const ALERT: SyncStatus[] = ['conflict', 'auth', 'error', 'rejected', 'too-big'];

function ConflictCard() {
  const { conflict } = useView();
  if (!conflict) return null;
  return (
    <section className="card alert" role="alert">
      <h2>{conflict.whole ? 'Há duas versões da casa' : 'Mexeram no mesmo produto'}</h2>
      {conflict.whole ? (
        <p>Este aparelho e a casa partilhada têm dados diferentes. Escolha qual fica. Pode exportar uma cópia em Casa antes.</p>
      ) : (
        <>
          <p>O resto já foi junto. Falta decidir só isto:</p>
          <ul>
            {conflict.items.slice(0, 8).map((c, i) => (
              <li key={i}>
                <strong>{c.label}</strong>
                <span>Aqui: {c.local}</span>
                <span>Outro aparelho: {c.remote}</span>
              </li>
            ))}
            {conflict.items.length > 8 && <li>e mais {conflict.items.length - 8}</li>}
          </ul>
        </>
      )}
      <div className="two">
        <button type="button" onClick={() => void engine.resolve('local')}>
          Ficar com o daqui
        </button>
        <button type="button" onClick={() => void engine.resolve('remote')}>
          Ficar com o outro
        </button>
      </div>
    </section>
  );
}

export function App() {
  const { status, persisted, recovered } = useView();
  // Uma ligação com #estoque=… abre a importação já preenchida, para conferir.
  const [tab, setTab] = useState<Tab>('estoque');
  const [recipe, setRecipe] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [planned, setPlanned] = useState(false);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [tab, recipe]);
  const go = (t: Tab) => {
    setRecipe(null);
    setDay(null);
    setPlanned(false);
    setTab(t);
  };
  return (
    <>
      <header className="top">
        <strong>Estoque de Casa</strong>
        <button type="button" className={ALERT.includes(status) ? 'pill warn' : 'pill'} onClick={() => go('casa')} aria-label={`Sincronização: ${PILL[status]}`}>
          {PILL[status]}
        </button>
      </header>
      <main ref={main} tabIndex={-1}>
        {!persisted && (
          <section className="card alert" role="alert">
            <h2>Este aparelho não está a guardar</h2>
            <p>Falta espaço ou o navegador está em modo privado. As alterações podem perder-se ao fechar.</p>
          </section>
        )}
        {recovered && (
          <section className="card alert" role="alert">
            <h2>Os dados antigos não abriram</h2>
            <p>Ficaram guardados à parte neste aparelho. Se tiver uma cópia de segurança, restaure-a em Casa.</p>
          </section>
        )}
        <ConflictCard />
        {tab === 'estoque' && <Inventory />}
        {tab === 'compras' && <Shopping />}
        {tab === 'receitas' && <Recipes day={day} open={recipe} onOpen={setRecipe} onPlanned={() => {
              go('menu');
              setPlanned(true);
            }} />}
        {tab === 'menu' && (
          <Menu
            showLast={planned}
            onRecipes={(d) => {
              go('receitas');
              setDay(d);
            }}
            onShopping={() => go('compras')}
            onOpen={(id) => {
              setTab('receitas');
              setRecipe(id);
            }}
          />
        )}
        {tab === 'casa' && <Home />}
      </main>
      <Toast />
      <nav aria-label="Secções">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-current={id === tab ? 'page' : undefined} onClick={() => go(id)}>
            <Icon name={id} />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
