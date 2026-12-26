import { useState, type FormEvent } from 'react';
import { act, say, useView } from '../app';
import * as actions from '../domain/actions';
import { parseList } from '../domain/importer';
import { localDate, nextDays, recipeNote, recipeStatus } from '../domain/stock';
import type { Recipe, Unit } from '../domain/types';
import { normName, qty, round, UNITS } from '../domain/units';
import { MAX_STEPS } from '../../shared/snapshot.mjs';
import { Confirm, Empty, Field, Icon, Options, parseInput, plural, Qty, shortDate, showDate, showInput, Text } from './kit';

export function Recipes({ day, open, onOpen, onPlanned }: { /** Dia escolhido no menu. */ day: string | null; open: string | null; onOpen: (id: string | null) => void; onPlanned: () => void }) {
  const { state } = useView();
  const [editing, setEditing] = useState<'new' | 'open' | null>(null);
  const [filter, setFilter] = useState<'all' | 'ready'>('all');
  const recipe = state.recipes.find((r) => r.id === open);

  if (editing === 'new' || (editing === 'open' && recipe))
    return (
      <Editor
        recipe={editing === 'open' ? recipe : undefined}
        onClose={() => setEditing(null)}
        onSaved={(id) => {
          setEditing(null);
          onOpen(id);
        }}
      />
    );
  if (recipe) return <Detail key={recipe.id} recipe={recipe} day={day} onBack={() => onOpen(null)} onEdit={() => setEditing('open')} onPlanned={onPlanned} />;

  const ready = state.recipes.filter((r) => recipeStatus(state, r).ready);
  const rows = (filter === 'ready' ? ready : [...state.recipes]).sort((a, b) => a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' }));
  return (
    <>
      <h1>Receitas</h1>
      {day && <p className="note">Escolha a receita para {showDate(day).toLowerCase()}.</p>}
      <button type="button" className="primary wide" onClick={() => setEditing('new')}>
        Nova receita
      </button>
      {state.recipes.length > 0 ? (
        <>
          <Options
            label="Mostrar"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `Todas (${state.recipes.length})` },
              { value: 'ready', label: `Tenho tudo (${ready.length})` },
            ]}
          />
          <section className="list">
            {rows.map((r) => {
              const s = recipeStatus(state, r);
              return (
                <div className="row" key={r.id}>
                  <button type="button" className="what" onClick={() => onOpen(r.id)}>
                    <strong>{r.name}</strong>
                    <small>
                      {recipeNote(r) || `${plural(r.servings, 'porção', 'porções')} · ${plural(r.ingredients.length, 'ingrediente', 'ingredientes')}`}
                    </small>
                  </button>
                  <span className={s.ready ? 'tag' : 'tag warn'}>{s.conflicts.length ? 'Conferir' : s.ready ? 'Tenho tudo' : `Faltam ${s.missing.length}`}</span>
                </div>
              );
            })}
            {!rows.length && <Empty title="Ainda não tem tudo para nenhuma receita" />}
          </section>
        </>
      ) : (
        <Empty title="Ainda não há receitas">
          <p>Guarde as que faz em casa. A app diz o que falta e põe na lista de compras.</p>
        </Empty>
      )}
    </>
  );
}

const Back = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="back" onClick={onClick}>
    <Icon name="voltar" />
    {label}
  </button>
);

function Detail({ recipe, day, onBack, onEdit, onPlanned }: { recipe: Recipe; day: string | null; onBack: () => void; onEdit: () => void; onPlanned: () => void }) {
  const { state } = useView();
  const [servings, setServings] = useState(recipe.servings);
  const [date, setDate] = useState(day ?? localDate());
  const [removing, setRemoving] = useState(false);
  const status = recipeStatus(state, recipe, servings);
  const set = (n: number) => setServings(Math.min(100, Math.max(1, n)));
  return (
    <>
      <Back label="Receitas" onClick={onBack} />
      <h1>{recipe.name}</h1>
      <section className="card">
        <div className="line">
          <strong>{plural(servings, 'porção', 'porções')}</strong>
          <div className="stepper">
            <button type="button" className="round" aria-label="Menos uma porção" disabled={servings <= 1} onClick={() => set(servings - 1)}>
              <Icon name="menos" />
            </button>
            <button type="button" className="round" aria-label="Mais uma porção" disabled={servings >= 100} onClick={() => set(servings + 1)}>
              <Icon name="mais" />
            </button>
          </div>
        </div>
        <ul className="plain">
          {recipe.ingredients.map((ing, i) => {
            const item = state.items.find((x) => x.id === ing.id);
            const lack = status.missing.find((m) => m.item.id === ing.id);
            const wrong = item && status.conflicts.includes(item.name);
            return (
              <li key={i}>
                <span>
                  {item?.name ?? ing.name}
                  <small> {qty(round((ing.amount * servings) / recipe.servings), ing.unit)}</small>
                </span>
                <span className={lack || wrong ? 'bad' : 'good'}>{wrong ? 'Confira a unidade' : lack ? `Falta ${qty(lack.lack, lack.item.unit)}` : 'Tem'}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card">
        <h2>Em que dia vai fazer?</h2>
        <Options
          label="Dia da refeição"
          value={date}
          onChange={setDate}
          options={nextDays(10).map((d, i) => {
            const { week, day: n } = shortDate(d);
            const busy = state.meals.filter((m) => m.date === d).map((m) => state.recipes.find((r) => r.id === m.recipeId)?.name);
            return { value: d, label: i === 0 ? `Hoje, ${n}` : `${week} ${n}`, detail: busy.join(', ') || 'livre' };
          })}
        />
        <button type="button" className="primary wide" onClick={() => act((s) => actions.planMeal(s, recipe.id, servings, date), 'Refeição no menu.') && onPlanned()}>
          Pôr no menu
        </button>
        <p className="muted">{status.ready ? 'Tem tudo em casa: não vai nada para as compras.' : 'Só o que falta vai para as compras. O que já tem fica de fora.'}</p>
      </section>
      {recipe.steps && (
        <section className="card">
          <h2>Modo de preparo</h2>
          <p className="steps">{recipe.steps}</p>
        </section>
      )}
      <div className="two">
        <button type="button" className="danger" onClick={() => setRemoving(true)}>
          Apagar
        </button>
        <button type="button" onClick={onEdit}>
          Editar
        </button>
      </div>
      {removing && (
        <Confirm
          title={`Apagar ${recipe.name}?`}
          text="Os ingredientes continuam no estoque."
          action="Apagar"
          onClose={() => setRemoving(false)}
          onYes={() => act((s) => actions.removeRecipe(s, recipe.id), 'Receita apagada.') && onBack()}
        />
      )}
    </>
  );
}

interface Line {
  key: number;
  name: string;
  amount: string;
  unit: Unit;
}
let lineKey = 0;
const blank = (): Line => ({ key: ++lineKey, name: '', amount: '', unit: 'un' });

function Editor({ recipe, onClose, onSaved }: { recipe?: Recipe; onClose: () => void; onSaved: (id: string) => void }) {
  const { state } = useView();
  const [name, setName] = useState(recipe?.name ?? '');
  const [servings, setServings] = useState(String(recipe?.servings ?? 4));
  const [steps, setSteps] = useState(recipe?.steps ?? '');
  const [paste, setPaste] = useState('');
  const [lines, setLines] = useState<Line[]>(
    () => recipe?.ingredients.map((i) => ({ key: ++lineKey, name: state.items.find((x) => x.id === i.id)?.name ?? i.name, amount: showInput(i.amount), unit: i.unit })) ?? [blank()],
  );
  const edit = (key: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const setLineName = (key: number, value: string) => {
    const item = state.items.find((i) => normName(i.name) === normName(value));
    edit(key, { name: value, ...(item ? { unit: item.unit } : {}) });
  };
  const importLines = () => {
    const { rows, errors } = parseList(paste);
    if (!rows.length) return say('Não encontrei ingredientes. Use uma linha para cada um.', { error: true });
    setLines((all) => [...all.filter((l) => l.name.trim() || l.amount), ...rows.map((r) => ({ key: ++lineKey, name: r.name, amount: showInput(r.amount), unit: r.unit }))]);
    setPaste(errors.join('\n'));
    say(errors.length ? 'Algumas linhas ficaram por ler. Corrija-as na caixa.' : 'Ingredientes adicionados. Confira antes de guardar.', { error: errors.length > 0 });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    let id = '';
    const ingredients = lines.filter((l) => l.name.trim() || l.amount.trim()).map((l) => ({ name: l.name, amount: parseInput(l.amount) ?? 0, unit: l.unit }));
    const ok = act((s) => {
      const r = actions.saveRecipe(s, { id: recipe?.id, name, servings: parseInput(servings) ?? 0, steps, ingredients });
      id = r.id;
      return r.state;
    }, 'Receita guardada.');
    if (ok) onSaved(id);
  };
  return (
    <form onSubmit={save}>
      <Back label="Cancelar" onClick={onClose} />
      <h1>{recipe ? 'Editar receita' : 'Nova receita'}</h1>
      <Field label="Nome">
        <Text value={name} onChange={setName} required maxLength={100} placeholder="Ex.: lasanha" />
      </Field>
      <Field label="Porções">
        <Text inputMode="numeric" pattern="[0-9]+" title="Um número inteiro" value={servings} onChange={setServings} required />
      </Field>
      <h2>Ingredientes</h2>
      <datalist id="ingredientes">
        {state.items.map((i) => (
          <option key={i.id} value={i.name} />
        ))}
      </datalist>
      {lines.map((l) => (
        <div className="ingredient" key={l.key}>
          <Text aria-label="Ingrediente" placeholder="Ingrediente" list="ingredientes" maxLength={100} value={l.name} onChange={(v) => setLineName(l.key, v)} />
          <Qty aria-label="Quantidade" placeholder="Qtd." value={l.amount} onChange={(v) => edit(l.key, { amount: v })} />
          <select aria-label="Unidade" value={l.unit} onChange={(e) => edit(l.key, { unit: e.target.value as Unit })}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <button type="button" className="round" aria-label={`Retirar ${l.name || 'ingrediente'}`} onClick={() => setLines((all) => (all.length > 1 ? all.filter((x) => x.key !== l.key) : [blank()]))}>
            <Icon name="fechar" />
          </button>
        </div>
      ))}
      <button type="button" className="wide" onClick={() => setLines((all) => [...all, blank()])}>
        Mais um ingrediente
      </button>
      <details>
        <summary>Colar a lista de ingredientes</summary>
        <Field label="Uma quantidade e um ingrediente por linha">
          <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'200 g de farinha\n2 ovos\n1/2 lt de leite'} />
        </Field>
        <button type="button" className="wide" onClick={importLines}>
          Passar para a receita
        </button>
      </details>
      <Field label="Modo de preparo">
        <textarea rows={6} maxLength={MAX_STEPS} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Opcional" />
      </Field>
      <div className="two">
        <button type="button" onClick={onClose}>
          Cancelar
        </button>
        <button className="primary">Guardar receita</button>
      </div>
    </form>
  );
}
