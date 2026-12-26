import { useState, type FormEvent } from 'react';
import { act, say, useView } from '../app';
import * as actions from '../domain/actions';
import { plannedNeeds, shoppingList, type BuyLine, type ListFilter } from '../domain/stock';
import type { Unit } from '../domain/types';
import { normName, qty } from '../domain/units';
import { Confirm, Empty, Field, Options, parseInput, plural, Qty, Sheet, showInput, Text, UnitSelect } from './kit';

type Open = 'add' | 'store' | 'finish' | 'removeStore' | { id: string } | null;

/** Porque é que o produto está na lista. */
const why = (l: BuyLine, store?: string) =>
  [
    `tem ${qty(l.item.stock, l.item.unit)}`,
    l.manual ? 'posto à mão' : l.recipes.length ? (l.recipes.length > 2 ? `para ${l.recipes.length} receitas do menu` : `para ${l.recipes.join(' e ')}`) : l.item.target !== null && `quer ter ${qty(l.item.target, l.item.unit)}`,
    store,
  ]
    .filter(Boolean)
    .join(' · ');

export function Shopping() {
  const { state } = useView();
  const [chosen, setFilter] = useState<ListFilter>('all');
  const [open, setOpen] = useState<Open>(null);
  const store = state.stores.find((s) => s.id === chosen);
  const filter = chosen === 'all' || chosen === 'none' || store ? chosen : 'all';
  const all = shoppingList(state);
  const count = (f: ListFilter) => plural(shoppingList(state, f).length, 'item', 'itens');
  const rows = shoppingList(state, filter).sort((a, b) => Number(a.checked) - Number(b.checked) || a.item.name.localeCompare(b.item.name, 'pt', { sensitivity: 'base' }));
  const cart = rows.filter((r) => r.checked && r.taking > 0);
  const conflicts = plannedNeeds(state).conflicts;
  const line = typeof open === 'object' && open ? all.find((l) => l.item.id === open.id) : undefined;
  const close = () => setOpen(null);

  return (
    <>
      <h1>Compras</h1>
      <div className="two">
        <button type="button" className="primary" onClick={() => setOpen('add')}>
          Adicionar item
        </button>
        <button type="button" onClick={() => setOpen('store')}>
          Nova loja
        </button>
      </div>
      {conflicts.length > 0 && <p className="note warn">Confira a unidade de {conflicts.join(', ')} nas receitas planejadas: não entrou na conta.</p>}
      {state.stores.length > 0 && (
        <Options
          label="Loja"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Todas as lojas', detail: count('all') },
            { value: 'none', label: 'Sem loja', detail: count('none') },
            ...state.stores.map((s) => ({ value: s.id, label: s.name, detail: count(s.id) })),
          ]}
        />
      )}
      {rows.length > 0 && <p className="muted">Aqui só está o que falta em casa. No mercado, marque o que puser no carrinho.</p>}
      <section className="list">
        {rows.map((l) => (
          <div key={l.item.id} className={l.checked ? 'row done' : 'row'}>
            <label className="tick">
              <input type="checkbox" checked={l.checked} aria-label={`${l.item.name} no carrinho`} onChange={(e) => act((s) => actions.setChecked(s, l.item.id, e.target.checked))} />
            </label>
            <button type="button" className="what" onClick={() => setOpen({ id: l.item.id })}>
              <strong>{l.item.name}</strong>
              <small>{why(l, state.stores.find((s) => s.id === l.storeId)?.name)}</small>
            </button>
            <strong className="amount">{qty(l.checked ? l.taking : l.total, l.item.unit)}</strong>
          </div>
        ))}
        {!rows.length && (
          <Empty title="Nada para comprar">
            <p>Os produtos aparecem aqui quando ficam abaixo do que quer ter em casa.</p>
          </Empty>
        )}
      </section>
      {rows.length > 0 && (
        <button type="button" className="primary wide" disabled={!cart.length} onClick={() => setOpen('finish')}>
          {cart.length ? `Finalizar compra (${cart.length})` : 'Marque o que pôs no carrinho'}
        </button>
      )}
      {store && (
        <button type="button" className="danger wide" onClick={() => setOpen('removeStore')}>
          Apagar a loja {store.name}
        </button>
      )}

      {open === 'add' && <AddSheet storeId={store?.id ?? null} onClose={close} />}
      {open === 'store' && <StoreSheet onCreated={setFilter} onClose={close} />}
      {line && <LineSheet key={line.item.id} line={line} onClose={close} />}
      {open === 'finish' && (
        <Confirm
          title="Finalizar compra?"
          text={`${plural(cart.length, 'produto passa', 'produtos passam')} para o estoque.`}
          action="Finalizar"
          onClose={close}
          onYes={() => {
            let bought = 0;
            act((s) => {
              const r = actions.finishShopping(s, filter);
              bought = r.bought;
              return r.state;
            }, 'Compra guardada no estoque.');
            if (!bought) say('Não havia nada marcado.', { error: true });
          }}
        />
      )}
      {open === 'removeStore' && store && (
        <Confirm title={`Apagar ${store.name}?`} text="Os produtos continuam na lista, sem loja." action="Apagar" onClose={close} onYes={() => act((s) => actions.removeStore(s, store.id), 'Loja apagada.')} />
      )}
    </>
  );
}

function AddSheet({ storeId, onClose }: { storeId: string | null; onClose: () => void }) {
  const { state } = useView();
  const [name, setName] = useState('');
  const [q, setQ] = useState('1');
  const [unit, setUnit] = useState<Unit>('un');
  const known = state.items.find((i) => normName(i.name) === normName(name));
  return (
    <Sheet title="Adicionar à lista" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (act((s) => actions.addToList(s, { name, q: parseInput(q) ?? 0, unit: known?.unit ?? unit, storeId }), 'Item adicionado.')) onClose();
        }}
      >
        <Field label="Produto">
          <Text value={name} onChange={setName} required maxLength={100} list="produtos" placeholder="Ex.: tomate" autoFocus />
        </Field>
        <datalist id="produtos">
          {state.items.map((i) => (
            <option key={i.id} value={i.name} />
          ))}
        </datalist>
        <div className="two">
          <Field label="Quantidade">
            <Qty value={q} onChange={setQ} required />
          </Field>
          <Field label="Unidade">
            <UnitSelect value={known?.unit ?? unit} disabled={Boolean(known)} onChange={setUnit} />
          </Field>
        </div>
        <div className="two">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary">Adicionar</button>
        </div>
      </form>
    </Sheet>
  );
}

function StoreSheet({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Sheet title="Nova loja" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const id = actions.newId();
          if (act((s) => actions.addStore(s, name, id), 'Loja criada.')) {
            onCreated(id);
            onClose();
          }
        }}
      >
        <Field label="Nome">
          <Text value={name} onChange={setName} required maxLength={45} placeholder="Ex.: farmácia" autoFocus />
        </Field>
        <div className="two">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary">Criar</button>
        </div>
      </form>
    </Sheet>
  );
}

function LineSheet({ line, onClose }: { line: BuyLine; onClose: () => void }) {
  const { state } = useView();
  const { item } = line;
  const [total, setTotal] = useState(showInput(line.total));
  const [taking, setTaking] = useState(showInput(line.taking));
  const [store, setStore] = useState(line.storeId ?? 'none');
  const save = (e: FormEvent) => {
    e.preventDefault();
    const t = parseInput(total) ?? 0;
    const g = parseInput(taking);
    const ok = act((s) => {
      let next = s;
      if (t !== line.total) next = actions.setOverride(next, item.id, t);
      if (g !== line.taking) next = actions.setTaking(next, item.id, g === t ? null : g);
      return actions.assignStore(next, item.id, store === 'none' ? null : store);
    }, 'Lista atualizada.');
    if (ok) onClose();
  };
  return (
    <Sheet title={item.name} onClose={onClose}>
      <form onSubmit={save}>
        <div className="two">
          <Field label={`Na lista (${item.unit})`}>
            <Qty value={total} onChange={setTotal} required />
          </Field>
          <Field label={`Vou levar (${item.unit})`}>
            <Qty value={taking} onChange={setTaking} required />
          </Field>
        </div>
        {line.manual && (
          <div className="note">
            <p>Quantidade posta à mão. O automático seria {qty(line.auto, item.unit)}.</p>
            <button
              type="button"
              onClick={() => {
                act((s) => actions.setOverride(s, item.id, null), 'Voltou ao automático.');
                onClose();
              }}
            >
              Voltar ao automático
            </button>
          </div>
        )}
        {state.stores.length > 0 && (
          <Field label="Loja">
            <select value={store} onChange={(e) => setStore(e.target.value)}>
              <option value="none">Sem loja</option>
              {state.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="two">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary">Guardar</button>
        </div>
      </form>
    </Sheet>
  );
}
