import { useEffect, useId, useRef, type ReactNode } from 'react';
import { notice } from '../app';
import type { Unit } from '../domain/types';
import { num, UNIT_LABELS, UNITS } from '../domain/units';

export const parseInput = (text: string): number | null => {
  const t = text.trim().replace(/\s/g, '').replace(',', '.');
  return t === '' ? null : Number(t);
};
export const showInput = (q: number | null | undefined) => (q == null ? '' : String(q).replace('.', ','));

const PATHS = {
  estoque: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  compras: 'M3 4h2l2.4 11h10.2L20 7H6M9 20h.01M17 20h.01',
  receitas: 'M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4',
  menu: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  casa: 'M3 11l9-8 9 8M6 9v11h12V9M10 20v-6h4v6',
  mais: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  fechar: 'M6 6l12 12M18 6L6 18',
  voltar: 'M15 5l-7 7 7 7',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Text(props: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const { onChange, ...rest } = props;
  return <input autoComplete="off" {...rest} onChange={(e) => onChange(e.target.value)} />;
}
export const Qty = (props: React.ComponentProps<typeof Text>) => <Text inputMode="decimal" pattern="[0-9]*[.,]?[0-9]*" title="Só números" {...props} />;

export function UnitSelect({ value, onChange, disabled }: { value: Unit; onChange: (u: Unit) => void; disabled?: boolean }) {
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Unit)}>
      {UNITS.map((u) => (
        <option key={u} value={u}>
          {UNIT_LABELS[u]}
        </option>
      ))}
    </select>
  );
}

/** Opções de escolha: sempre do mesmo tamanho, em duas colunas. */
export function Options<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; detail?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="two" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="option" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          <span>{o.label}</span>
          {o.detail && <small>{o.detail}</small>}
        </button>
      ))}
    </div>
  );
}

export function Toast() {
  const n = notice.use();
  return (
    <div className="toast" role="status" aria-live="polite">
      {n && (
        <div key={n.id} className={n.error ? 'error' : ''}>
          <span>{n.text}</span>
          {n.undo && (
            <button type="button" onClick={n.undo}>
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const problem = notice.use();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    notice.set(null);
    return () => {
      dialog.close();
      if (notice.get()?.error) notice.set(null);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="round" aria-label="Fechar" onClick={onClose}>
            <Icon name="fechar" />
          </button>
        </header>
        {/* Uma folha aberta tapa os avisos da página: o erro aparece aqui dentro. */}
        <div role="alert">{problem?.error && <p className="note warn">{problem.text}</p>}</div>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="two">
        <button type="button" onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            onYes();
            onClose();
          }}
        >
          {action}
        </button>
      </div>
    </Sheet>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <strong>{title}</strong>
    {children}
  </div>
);
export const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
/** Dia curto para listas: "dom" e "27/12". */
export const shortDate = (d: string) => {
  const date = new Date(`${d}T12:00:00`);
  return { week: date.toLocaleDateString('pt-PT', { weekday: 'long' }).slice(0, 3), day: `${date.getDate()}/${date.getMonth() + 1}` };
};
export const showDate = (d: string) => {
  const date = new Date(`${d}T12:00:00`);
  const text = date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};
