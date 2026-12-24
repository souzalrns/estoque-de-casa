import { act, useView } from '../app';
import { cookMeal, removeMeal } from '../domain/actions';
import { localDate, recipeStatus } from '../domain/stock';
import { Empty, plural, showDate } from './kit';

export function Menu({ onRecipes, onOpen }: { onRecipes: () => void; onOpen: (recipeId: string) => void }) {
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
            <p className={status.ready ? 'good' : 'bad'}>
              {status.conflicts.length ? `Confira a unidade de ${status.conflicts.join(', ')}` : status.ready ? 'Tem tudo em casa' : `Falta ${status.missing.map((x) => x.item.name).join(', ')}`}
            </p>
            <div className="two">
              <button type="button" onClick={() => act((s) => removeMeal(s, m.id), 'Refeição retirada do menu.')}>
                Retirar
              </button>
              <button type="button" className="primary" onClick={() => act((s) => cookMeal(s, m.id), 'Ingredientes descontados do estoque.')}>
                Cozinhei
              </button>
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
