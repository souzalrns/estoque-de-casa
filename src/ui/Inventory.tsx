import { useState, type FormEvent } from 'react';
import { act, useView } from '../app';
import * as actions from '../domain/actions';
import { applyImport, prepareImport, type ImportRow } from '../domain/importer';
import { automatic, plannedNeeds, toBuy } from '../domain/stock';
import type { Item, Unit } from '../domain/types';
import { convert, normName, num, qty, STEP } from '../domain/units';
import { Confirm, Empty, Field, Icon, Options, parseInput, plural, Qty, Sheet, showInput, Text, UnitSelect } from './kit';

type Open = { kind: 'new' } | { kind: 'import' } | { kind: 'item'; id: string } | null;

function initialImport() {
  try {
    const m = location.hash.match(/^#estoque=(.+)$/);
    if (!m) return '';
    history.replaceState(null, '', location.pathname + location.search);
    return decodeURIComponent(m[1]).slice(0, 20_000);
  } catch {
    return '';
  }
}

export function Inventory() {
  const { state } = useView();
  const [linked] = useState(initialImport);
  const [open, setOpen] = useState<Open>(linked ? { kind: 'import' } : null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>('all');
  const planned = plannedNeeds(state);
  const low = state.items.filter((i) => toBuy(state, i, planned) > 0);
  const rows = (filter === 'low' ? low : state.items)
    .filter((i) => normName(i.name).includes(normName(search)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' }));

  return (
    <>
      <h1>Estoque</h1>
      <div className="two">
        <button type="button" className="primary" onClick={() => setOpen({ kind: 'new' })}>
          Adicionar produto
        </button>
        <button type="button" onClick={() => setOpen({ kind: 'import' })}>
          Colar uma lista
        </button>
      </div>
      {state.items.length > 0 ? (
        <>
          <Options
            label="Mostrar"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `Tudo (${state.items.length})` },
              { value: 'low', label: `Em falta (${low.length})` },
            ]}
          />
          {state.items.length > 8 && <Text type="search" aria-label="Pesquisar produto" placeholder="Pesquisar produto" value={search} onChange={setSearch} />}
          <section className="list">
            {rows.map((i) => (
              <Row key={i.id} item={i} buy={toBuy(state, i, planned)} onOpen={() => setOpen({ kind: 'item', id: i.id })} />
            ))}
            {!rows.length && <Empty title={search ? 'Nenhum produto com esse nome' : 'Não falta nada'} />}
          </section>
        </>
      ) : (
        <Empty title="O estoque está vazio">
          <p>Adicione os produtos que não podem faltar e diga quanto quer ter de cada um. Quando baixar, a lista de compras faz-se sozinha.</p>
        </Empty>
      )}
      {open?.kind === 'new' && <ItemSheet onClose={() => setOpen(null)} />}
      {open?.kind === 'item' && state.items.some((i) => i.id === open.id) && <ItemSheet key={open.id} item={state.items.find((i) => i.id === open.id)} onClose={() => setOpen(null)} />}
      {open?.kind === 'import' && <ImportSheet initial={linked} onClose={() => setOpen(null)} />}
    </>
  );
}

function Row({ item, buy, onOpen }: { item: Item; buy: number; onOpen: () => void }) {
  const step = STEP[item.unit];
  const move = (delta: number) => act((s) => actions.adjustStock(s, item.id, delta));
  const detail = buy > 0 ? `comprar ${qty(buy, item.unit)}` : item.target !== null ? `ideal ${qty(item.target, item.unit)}` : 'sem ideal definido';
  return (
    <div className={buy > 0 ? 'row low' : 'row'}>
      <button type="button" className="what" onClick={onOpen}>
        <strong>{item.name}</strong>
        <small>{detail}</small>
      </button>
      <div className="stepper">
        <button type="button" className="round" disabled={item.stock <= 0} aria-label={`Usei ${qty(step, item.unit)} de ${item.name}`} onClick={() => move(-step)}>
          <Icon name="menos" />
        </button>
        <output>
          {num(item.stock)}
          <small>{item.unit}</small>
        </output>
        <button type="button" className="round" aria-label={`Juntei ${qty(step, item.unit)} de ${item.name}`} onClick={() => move(step)}>
          <Icon name="mais" />
        </button>
      </div>
    </div>
  );
}

function ItemSheet({ item, onClose }: { item?: Item; onClose: () => void }) {
  const { state } = useView();
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState<Unit>(item?.unit ?? 'un');
  const [stock, setStock] = useState(showInput(item?.stock ?? 0));
  const [target, setTarget] = useState(showInput(item?.target));
  const [removing, setRemoving] = useState(false);
  const [warn, setWarn] = useState(false);
  const manual = item ? state.overrides[item.id] : undefined;

  const pickUnit = (next: Unit) => {
    const to = (text: string) => {
      const q = parseInput(text);
      return q === null || !Number.isFinite(q) ? text : showInput(convert(q, unit, next) ?? q);
    };
    setWarn(Boolean(item) && convert(1, unit, next) === null);
    setStock(to(stock));
    setTarget(to(target));
    setUnit(next);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const input = { name, unit, stock: parseInput(stock) ?? 0, target: parseInput(target) };
    if (act((s) => (item ? actions.editItem(s, item.id, input) : actions.addItem(s, input)), item ? 'Produto atualizado.' : 'Produto adicionado.')) onClose();
  };
  return (
    <Sheet title={item ? item.name : 'Novo produto'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Nome">
          <Text value={name} onChange={setName} required maxLength={100} placeholder="Ex.: leite" autoFocus={!item} />
        </Field>
        <Field label="Unidade" hint={warn ? 'Estas unidades não têm conversão. Confira as quantidades abaixo.' : undefined}>
          <UnitSelect value={unit} onChange={pickUnit} />
        </Field>
        <div className="two">
          <Field label="Tenho agora">
            <Qty value={stock} onChange={setStock} required />
          </Field>
          <Field label="Quero ter sempre">
            <Qty value={target} onChange={setTarget} placeholder="Opcional" />
          </Field>
        </div>
        {item && manual !== undefined && (
          <div className="note">
            <p>
              Na lista está {qty(manual, item.unit)}, posto à mão. O automático seria {qty(automatic(state, item), item.unit)}.
            </p>
            <button type="button" onClick={() => act((s) => actions.setOverride(s, item.id, null), 'Voltou ao automático.')}>
              Voltar ao automático
            </button>
          </div>
        )}
        <div className="two">
          {item ? (
            <button type="button" className="danger" onClick={() => setRemoving(true)}>
              Apagar
            </button>
          ) : (
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
          )}
          <button className="primary">Guardar</button>
        </div>
      </form>
      {removing && item && (
        <Confirm
          title={`Apagar ${item.name}?`}
          text="Sai do estoque e da lista de compras."
          action="Apagar"
          onClose={() => setRemoving(false)}
          onYes={() => act((s) => actions.removeItem(s, item.id), 'Produto apagado.') && onClose()}
        />
      )}
    </Sheet>
  );
}

function ImportSheet({ initial, onClose }: { initial: string; onClose: () => void }) {
  const { state } = useView();
  const [raw, setRaw] = useState(initial);
  const [plan, setPlan] = useState<{ rows: ImportRow[]; errors: string[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  if (!plan)
    return (
      <Sheet title="Colar uma lista" onClose={onClose}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPlan(prepareImport(state, raw));
          }}
        >
          <Field label="O que tem em casa" hint="Uma quantidade e um produto por linha.">
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} required maxLength={20_000} rows={8} placeholder={'3 maçãs\n400 g chocolate\n1,5 lt de leite'} />
          </Field>
          <div className="two">
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
            <button className="primary">Conferir</button>
          </div>
        </form>
      </Sheet>
    );
  const ask = plan.rows.filter((r) => r.finalAmount === null);
  return (
    <Sheet title="Conferir a lista" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const rows = plan.rows.map((r) => (r.finalAmount === null ? { ...r, finalAmount: parseInput(answers[r.name] ?? '') } : r));
          if (act((s) => applyImport(s, rows), `${plural(rows.length, 'produto atualizado', 'produtos atualizados')}.`)) onClose();
        }}
      >
        {plan.errors.length > 0 && (
          <div className="note warn">
            <p>Não percebi estas linhas, ficam de fora:</p>
            <ul>
              {plan.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {ask.map((r) => (
          <Field key={r.name} label={`${r.name}: quanto tem em ${r.finalUnit}?`} hint={`Na lista: ${qty(r.amount, r.unit)}. No estoque está em ${r.finalUnit}.`}>
            <Qty required value={answers[r.name] ?? ''} onChange={(v) => setAnswers({ ...answers, [r.name]: v })} />
          </Field>
        ))}
        {plan.rows.length > 0 && <p>A quantidade em casa destes produtos passa a ser esta. O ideal e os outros produtos não mudam.</p>}
        <ul className="plain">
          {plan.rows
            .filter((r) => r.finalAmount !== null)
            .map((r) => (
              <li key={r.name}>
                <span>
                  {r.name}
                  {!r.itemId && <small> novo</small>}
                </span>
                <strong>{qty(r.finalAmount!, r.finalUnit)}</strong>
              </li>
            ))}
        </ul>
        <div className="two">
          <button type="button" onClick={() => setPlan(null)}>
            Corrigir
          </button>
          <button className="primary" disabled={!plan.rows.length}>
            Guardar no estoque
          </button>
        </div>
      </form>
    </Sheet>
  );
}
