import type { DevBooleanVar, DevNumberVar, DevSelectVar, DevVarDescriptor } from '@/core/devTypes';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function section(title: string, onReset?: () => void): HTMLElement {
  const sec = el('section', 'dev-section');
  const head = el('div', 'dev-section-head');
  head.appendChild(el('h4', 'dev-section-title', title));
  if (onReset) {
    const btn = el('button', 'dev-mini-btn', 'Reset');
    btn.type = 'button';
    btn.title = `Reset ${title} group`;
    btn.addEventListener('click', onReset);
    head.appendChild(btn);
  }
  sec.appendChild(head);
  return sec;
}

export function row(tag: 'div' | 'form' = 'div'): HTMLElement {
  return el(tag, 'dev-row');
}

export function pillBtn(label: string, active: boolean, onClick: () => void): HTMLButtonElement {
  const btn = el('button', `dev-pill-btn${active ? ' is-active' : ''}`, label);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

export function submitBtn(label: string): HTMLButtonElement {
  const btn = el('button', 'dev-pill-btn', label);
  btn.type = 'submit';
  return btn;
}

export function checkbox(
  label: string,
  checked: boolean,
  onChange: (value: boolean) => void,
): HTMLLabelElement {
  const wrap = el('label', 'dev-check-row');
  const cb = el('input');
  cb.type = 'checkbox';
  cb.checked = checked;
  cb.addEventListener('change', () => onChange(cb.checked));
  wrap.append(cb, document.createTextNode(label));
  return wrap;
}

export function selectEl(
  options: readonly string[],
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const sel = el('select', 'dev-select');
  for (const opt of options) {
    const o = el('option', undefined, opt);
    o.value = opt;
    sel.appendChild(o);
  }
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

export function numberInput(placeholder: string): HTMLInputElement {
  const input = el('input', 'dev-input dev-input-coord');
  input.type = 'number';
  input.step = 'any';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);
  return input;
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

export function sliderRow(
  label: string,
  opts: { min: number; max: number; step: number; value: number; defaultValue?: number },
  onInput: (value: number) => void,
  format: (value: number) => string = formatNumber,
): HTMLLabelElement {
  const wrap = el('label', 'dev-slider-row');
  const head = el('div', 'dev-slider-head');
  const valSpan = el('span', undefined, format(opts.value));
  head.append(el('span', undefined, label), valSpan);

  const input = el('input');
  input.type = 'range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  input.value = String(opts.value);
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    const n = Number(input.value);
    onInput(n);
    valSpan.textContent = format(n);
  });
  if (opts.defaultValue !== undefined) {
    input.title = 'Double-click to reset';
    input.addEventListener('dblclick', () => {
      const d = opts.defaultValue as number;
      onInput(d);
      input.value = String(d);
      valSpan.textContent = format(d);
    });
  }
  wrap.append(head, input);
  return wrap;
}

function buildVarControl(
  v: DevNumberVar | DevBooleanVar | DevSelectVar,
  onChanged?: () => void,
): HTMLElement {
  if (v.kind === 'boolean') {
    return checkbox(v.label, v.get(), (val) => {
      v.set(val);
      onChanged?.();
    });
  }
  if (v.kind === 'select') {
    const wrap = el('label', 'dev-slider-row');
    wrap.appendChild(el('span', 'dev-slider-head', v.label));
    wrap.appendChild(
      selectEl(v.options, v.get(), (val) => {
        v.set(val);
        onChanged?.();
      }),
    );
    return wrap;
  }
  return sliderRow(
    v.label,
    { min: v.min, max: v.max, step: v.step, value: v.get(), defaultValue: v.defaultValue },
    (n) => {
      v.set(n);
      onChanged?.();
    },
  );
}

export function varControl(v: DevVarDescriptor, onChanged?: () => void): HTMLElement {
  return buildVarControl(v, onChanged);
}
