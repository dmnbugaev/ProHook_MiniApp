/** Нормализация поискового текста: регистр, ё→е, только буквы/цифры. */
export function normalizeText(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^0-9a-zа-я]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Раскладка: «vjynbhjdfnm» → «монтировать» и обратно. */
const RU = "йцукенгшщзхъфывапролджэячсмитьбю.";
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,./";

function switchLayout(value: string): string {
  let result = "";
  for (const char of value.toLowerCase()) {
    const ru = RU.indexOf(char);
    if (ru >= 0) {
      result += EN[ru];
      continue;
    }
    const en = EN.indexOf(char);
    if (en >= 0) {
      result += RU[en];
      continue;
    }
    result += char;
  }
  return result;
}

/** Простая транслитерация латиницы в кириллицу: darkside → дарксайд. */
const TRANSLIT: Record<string, string> = {
  a: "а",
  b: "б",
  v: "в",
  g: "г",
  d: "д",
  e: "е",
  yo: "ё",
  zh: "ж",
  z: "з",
  i: "и",
  j: "й",
  k: "к",
  l: "л",
  m: "м",
  n: "н",
  o: "о",
  p: "п",
  r: "р",
  s: "с",
  t: "т",
  u: "у",
  f: "ф",
  h: "х",
  c: "ц",
  ch: "ч",
  sh: "ш",
  sch: "щ",
  y: "ы",
  yu: "ю",
  ya: "я",
  x: "кс",
  w: "в",
  q: "к",
};

function translitToCyrillic(value: string): string {
  let result = "";
  let rest = value.toLowerCase();
  while (rest.length > 0) {
    let matched = false;
    for (const len of [3, 2, 1]) {
      if (rest.length < len) continue;
      const chunk = rest.slice(0, len);
      const replacement = TRANSLIT[chunk];
      if (replacement !== undefined && (len === 1 || /[a-z]{3}/.test(chunk))) {
        result += replacement;
        rest = rest.slice(len);
        matched = true;
        break;
      }
    }
    if (!matched) {
      result += rest[0];
      rest = rest.slice(1);
    }
  }
  return result;
}

/**
 * Варианты запроса: как введён, со переключённой раскладкой и в
 * транслите. Поиск проходит, если любой вариант целиком найден в
 * нормализованном «стоге сена» (название + артикул + категория).
 */
export function queryVariants(raw: string): string[] {
  const base = normalizeText(raw);
  if (!base) return [];
  const variants = new Set<string>([base]);
  const switched = normalizeText(switchLayout(base));
  if (switched && switched !== base) variants.add(switched);
  const translit = normalizeText(translitToCyrillic(base));
  if (translit && translit !== base && translit !== switched) {
    variants.add(translit);
  }
  return [...variants];
}

export function matchesQuery(haystack: string, variants: string[]): boolean {
  if (variants.length === 0) return true;
  return variants.some((variant) => {
    const tokens = variant.split(" ").filter(Boolean);
    return tokens.every((token) => haystack.includes(token));
  });
}
