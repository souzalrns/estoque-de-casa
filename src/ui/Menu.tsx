import { useState } from 'react';
import { act, useView } from '../app';
import { cookMeal, removeMeal } from '../domain/actions';
import { localDate, menuStatus, nextDays, recipeNote, recipeStatus } from '../domain/stock';
import type { Meal } from '../domain/types';
import { qty } from '../domain/units';
import { plural, shortDate } from './kit';

const DAYS = 10;

/** Um dia por linha. Tocar numa refeição abre o que falta, o que já há e os botões. */
export function Menu({ showLast, onRecipes, onShopping, onOpen }: { /** Acabou de planejar: abre essa refeição para ver o que falta. */ showLast: boolean; onRecipes: (day: string) => void; onShopping: () => void; onOpen: (recipeId: string) => void }) {
  const { state } = useView();
  const [open, setOpen] = useState<string | null>(showLast ? (state.meals.at(-1)?.id ?? null) : null);
  const today = localDate();
  const status = menuStatus(state);
  const days = nextDays(DAYS);
  // Refeições que já passaram ou que estão depois dos 10 dias também aparecem.
  const all = [...new Set([...days, ...state.meals.map((m) => m.date)])].sort();
  const missing = state.meals.some((m) => status.get(m.id)?.missing.length);

  const details = (m: Meal) => {
    const recipe = state.recipes.find((r) => r.id === m.recipeId)!;
    const s = status.get(m.id)!;
    // Dá para fazer já, mesmo fora da ordem do menu.
    const now = recipeStatus(state, recipe, m.servings).ready;
    return (
      <div className="meal">
        {s.conflicts.length > 0 && <p className="bad">Confira a unidade de {s.conflicts.join(', ')}.</p>}
        {s.ready && <p className="good">Tem tudo em casa. Pode cozinhar.</p>}
        {s.missing.length > 0 && (
          <p>
            <strong className="bad">Falta comprar:</strong> {s.missing.map((x) => `${x.item.name} (${qty(x.lack, x.item.unit)})`).join(', ')}
          </p>
        )}
        {!s.ready && s.enough.length > 0 && (
          <p>
            <strong className="good">Já tem em casa:</strong> {s.enough.map((i) => i.name).join(', ')}
          </p>
        )}
        <div className="two">
          <button type="button" onClick={() => onOpen(recipe.id)}>
            Ver receita
          </button>
          {now ? (
            <button type="button" className="primary" onClick={() => act((x) => cookMeal(x, m.id), 'Ingredientes descontados do estoque.')}>
              Cozinhei
            </button>
          ) : (
            <button type="button" className="primary" onClick={onShopping}>
              Ver compras
            </button>
          )}
          <button type="button" className="danger" onClick={() => act((x) => removeMeal(x, m.id), 'Refeição retirada do menu.')}>
            Retirar
          </button>
          <button type="button" onClick={() => onRecipes(m.date)}>
            Juntar receita
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <h1>Menu</h1>
      <p className="muted">
        {state.meals.length === 0
          ? `Os próximos ${DAYS} dias. Toque num dia para escolher a receita.`
          : `${plural(state.meals.length, 'refeição planejada', 'refeições planejadas')}. ${missing ? 'O que falta comprar já está em Compras.' : 'Tem tudo em casa.'}`}
      </p>
      <section className="list">
        {all.map((d) => {
          const { week, day } = shortDate(d);
          const meals = state.meals.filter((m) => m.date === d && status.has(m.id));
          return (
            <div className="day" key={d}>
              <div className={d === today ? 'date today' : 'date'}>
                <strong>{day}</strong>
                <small>{d === today ? 'hoje' : week}</small>
              </div>
              <div className="meals">
                {meals.map((m) => {
                  const recipe = state.recipes.find((r) => r.id === m.recipeId)!;
                  const s = status.get(m.id)!;
                  return (
                    <div key={m.id}>
                      <button type="button" className="what" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                        <strong>{recipe.name}</strong>
                        <small>{recipeNote(recipe) || plural(m.servings, 'porção', 'porções')}</small>
                        <small className={s.ready ? 'good' : 'bad'}>
                          {d < today && 'Já passou · '}
                          {s.conflicts.length ? 'Conferir unidades' : s.ready ? 'Tem tudo em casa' : `Falta comprar ${plural(s.missing.length, 'produto', 'produtos')}`}
                        </small>
                      </button>
                      {open === m.id && details(m)}
                    </div>
                  );
                })}
                {!meals.length && (
                  <button type="button" className="what free" onClick={() => onRecipes(d)}>
                    Escolher receita
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
