export type Unit = 'un' | 'g' | 'kg' | 'ml' | 'lt';

export interface Item {
  id: string;
  name: string;
  unit: Unit;
  stock: number;
  /** Quantidade ideal em casa. null = sem reposição automática. */
  target: number | null;
}
export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  amount: number;
}
export interface Recipe {
  id: string;
  name: string;
  servings: number;
  steps: string;
  ingredients: Ingredient[];
}
export interface Meal {
  id: string;
  recipeId: string;
  servings: number;
  /** AAAA-MM-DD, no fuso do aparelho. */
  date: string;
}
export interface Store {
  id: string;
  name: string;
}
export interface Snapshot {
  items: Item[];
  recipes: Recipe[];
  meals: Meal[];
  stores: Store[];
  /** Quantidade a comprar definida à mão. */
  overrides: Record<string, number>;
  checked: Record<string, boolean>;
  /** Quantidade realmente colocada no carrinho. */
  actual: Record<string, number>;
  assignments: Record<string, string>;
}
