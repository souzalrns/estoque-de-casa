import { act, useView } from '../app';
import { cookMeal, removeMeal } from '../domain/actions';
import { localDate, recipeStatus } from '../domain/stock';
import { qty } from '../domain/units';
import { Empty, plural, showDate } from './kit';

export function Menu({ onRecipes, onShopping, onOpen }: { onRecipes: () => void; onShopping: () => void; onOpen: (recipeId: string) => void }) {
  const { state } = useView();
  const today = localDate();
  const meals = [...state.meals].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <h1>Menu</h1>
      <button type="button" className="primary wide" onClick={onRecipes}>
        Planejar uma refeição
      </button>
      {meals.map((m) => {
        const recipe = state.recipes.find((r) => r.id === m.recipeId);
        if (!recipe) return null;
        const status = recipeStatus(state, recipe, m.servings);
        return (
          <section className="card" key={m.id}>
            <small>
              {m.date === today ? 'Hoje' : showDate(m.date)}
              {m.date < today && ' · já passou'}
            </small>
            <button type="button" className="what" onClick={() => onOpen(recipe.id)}>
              <strong>{recipe.name}</strong>
              <small>{plural(m.servings, 'porção', 'porções')}</small>
            </button>
            {status.conflicts.length > 0 && <p className="bad">Confira a unidade de {status.conflicts.join(', ')}.</p>}
            {status.ready ? (
              <p className="good">Tem tudo em casa. Pode cozinhar.</p>
            ) : (
              <>
                {status.missing.length > 0 && (
                  <p>
                    <strong className="bad">Falta comprar:</strong> {status.missing.map((x) => `${x.item.name} (${qty(x.lack, x.item.unit)})`).join(', ')}
                  </p>
                )}
                {status.enough.length > 0 && (
                  <p>
                    <strong className="good">Já tem em casa:</strong> {status.enough.map((i) => i.name).join(', ')}
                  </p>
                )}
              </>
            )}
            <div className="two">
              <button type="button" onClick={() => act((s) => removeMeal(s, m.id), 'Refeição retirada do menu.')}>
                Retirar
              </button>
              {status.missing.length ? (
                <button type="button" className="primary" onClick={onShopping}>
                  Ver compras
                </button>
              ) : (
                <button type="button" className="primary" onClick={() => act((s) => cookMeal(s, m.id), 'Ingredientes descontados do estoque.')}>
                  Cozinhei
                </button>
              )}
            </div>
          </section>
        );
      })}
      {!meals.length && (
        <Empty title="Nenhuma refeição planejada">
          <p>Abra uma receita e escolha o dia. O que faltar entra na lista de compras.</p>
        </Empty>
      )}
    </>
  );
}
