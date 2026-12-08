/** 이름을 식별자로 바꾸고 겹치면 번호를 붙인다. */
export class NameTable {
  private readonly used = new Set<string>();
  private readonly style: 'camel' | 'snake';
  private readonly reserved: ReadonlySet<string>;

  constructor(style: 'camel' | 'snake', reserved: Iterable<string>) {
    this.style = style;
    this.reserved = new Set(reserved);
  }

  /** 이미 쓰인 이름으로 둔다(도우미 등). */
  reserve(name: string): void {
    this.used.add(name);
  }

  /** 새 이름. */
  make(raw: string, fallback = 'value'): string {
    const base =
      identifier(raw, this.style) || identifier(fallback, this.style) || 'value';
    let name = this.reserved.has(base) ? `${base}_` : base;
    for (let n = 2; this.used.has(name); n++) name = `${base}${n}`;
    this.used.add(name);
    return name;
  }

  /** 이 표를 이어받는 새 표(함수 안의 이름). 바깥 이름과도 겹치지 않는다. */
  child(): NameTable {
    const table = new NameTable(this.style, this.reserved);
    for (const name of this.used) table.used.add(name);
    return table;
  }
}

/** 글자를 낱말로 나눠 camelCase · snake_case 식별자로. ASCII 가 아닌 글자는 버린다. */
export function identifier(raw: string, style: 'camel' | 'snake'): string {
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase());
  if (words.length === 0) return '';
  const joined =
    style === 'snake'
      ? words.join('_')
      : words[0] +
        words
          .slice(1)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1))
          .join('');
  return /^[0-9]/.test(joined) ? `_${joined}` : joined;
}
