/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
/**
 * Lightweight, zero-dependency Bijoy Classic (SutonnyMJ / SutonnyOMJ / Boishakhi / Tonny)
 * ANSI-to-Unicode Bengali converter + Bengali/Indic Unicode repair utilities.
 * Keeps bundle size tiny (~3 KB) while enabling Foliora to read both modern Unicode
 * and legacy Bangladeshi Bijoy-encoded PDFs cleanly.
 */

const BIJOY_FONT_NAME_RE =
  /sutonny|bijoy|tonny|boishakhi|borno|sulekha|bansi|bangsee|dhanshiri|ekushey.*ansi|kongsho|moina|rupali.*ansi/i;

// Ordered multi-char sequences first, then single-char Bijoy ANSI -> Unicode Bangla map
const BIJOY_MULTI_MAP: Array<[string, string]> = [
  ['Av', 'আ'],
  ['A', 'অ'],
  ['‡v', 'ো'],
  ['†v', 'ো'],
  ['‡Š', 'ৌ'],
  ['†Š', 'ৌ'],
  ['`¨', 'দ্য'],
  ['`ª', 'দ্র'],
  ['cÖ', 'প্র'],
  ['µ', 'ক্র'],
  ['ÿ', 'ক্ষ'],
  ['¶', 'ক্ষ'],
  ['Á', 'জ্ঞ'],
  ['Â', 'ঞ্চ'],
  ['Ã', 'ঞ্ছ'],
  ['Ä', 'ঞ্জ'],
  ['Å', 'ঞ্ঝ'],
  ['Æ', 'ট্ট'],
  ['Ç', 'ড্ড'],
  ['È', 'ণ্ট'],
  ['É', 'ণ্ঠ'],
  ['Ê', 'ণ্ড'],
  ['Ë', 'ত্ত'],
  ['Ì', 'ত্থ'],
  ['Í', 'ত্ন'],
  ['Î', 'ত্র'],
  ['Ï', 'দ্দ'],
  ['Ð', 'দ্ধ'],
  ['Ñ', 'দ্ব'],
  ['Ò', 'দ্ম'],
  ['Ó', 'ন্ত'],
  ['Ô', 'ন্থ'],
  ['Õ', 'ন্দ'],
  ['Ö', 'ন্ধ'],
  ['×', 'ন্ন'],
  ['Ø', 'দ্ব'],
  ['Ù', 'দ্ম'],
  ['Ú', 'ন্ত'],
  ['Û', 'ন্থ'],
  ['Ü', 'ন্দ'],
  ['Ý', 'ন্ধ'],
  ['Þ', 'প্ট'],
  ['ß', 'প্ত'],
  ['à', 'প্ন'],
  ['á', 'প্প'],
  ['â', 'প্ল'],
  ['ã', 'প্স'],
  ['ä', 'ব্জ'],
  ['å', 'ব্দ'],
  ['æ', 'ব্ধ'],
  ['ç', 'ব্ব'],
  ['è', 'ব্ল'],
  ['é', 'ভ্র'],
  ['ê', 'ম্ন'],
  ['ë', 'ম্প'],
  ['ì', 'ম্ফ'],
  ['í', 'ম্ব'],
  ['î', 'ম্ভ'],
  ['ï', 'ম্ম'],
  ['ð', 'ম্ল'],
  ['ñ', 'ল্ক'],
  ['ò', 'ল্গ'],
  ['ó', 'ল্ট'],
  ['ô', 'ল্ড'],
  ['õ', 'ল্প'],
  ['ö', 'ল্ফ'],
  ['÷', 'ল্ব'],
  ['ø', 'ল্ম'],
  ['ù', 'ল্ল'],
  ['ú', 'শ্চ'],
  ['û', 'শ্ন'],
  ['ü', 'শ্ব'],
  ['ý', 'শ্ম'],
  ['þ', 'শ্ল'],
  ['¯‹', 'স্ক'],
  ['¯’', 'স্থ'],
  ['¯^', 'স্ব'],
  ['¯ú', 'স্প'],
  ['¯§', 'স্ম'],
  ['¯Í', 'স্ত'],
  ['¯—', 'স্ত'],
  ['¯œ', 'স্ন'],
  ['¯ø', 'স্ল'],
  ['ó', 'ষ্ট'],
  ['ô', 'ষ্ঠ'],
  ['ò', 'ষ্ণ'],
  ['ò', 'ষ্ণ'],
  ['ª', '্র'],
  ['«', '্র'],
  ['¨', '্য'],
  ['Ö', '্র'],
  ['„', 'ৃ'],
  ['…', 'ৃ'],
];

const BIJOY_SINGLE_MAP: Record<string, string> = {
  B: 'ই',
  C: 'ঈ',
  D: 'উ',
  E: 'ঊ',
  F: 'ঋ',
  G: 'এ',
  H: 'ঐ',
  I: 'ও',
  J: 'ঔ',
  K: 'ক',
  L: 'খ',
  M: 'গ',
  N: 'ঘ',
  O: 'ঙ',
  P: 'চ',
  Q: 'ছ',
  R: 'জ',
  S: 'ঝ',
  T: 'ঞ',
  U: 'ট',
  V: 'ঠ',
  W: 'ড',
  X: 'ঢ',
  Y: 'ণ',
  Z: 'ত',
  _: 'থ',
  '`': 'দ',
  a: 'ধ',
  b: 'ন',
  c: 'প',
  d: 'ফ',
  e: 'ব',
  f: 'ভ',
  g: 'ম',
  h: 'য',
  i: 'র',
  j: 'ল',
  k: 'শ',
  l: 'ষ',
  m: 'স',
  n: 'হ',
  o: 'ড়',
  p: 'ঢ়',
  q: 'য়',
  r: 'ৎ',
  s: 'ং',
  t: 'ঃ',
  u: 'ঁ',
  v: 'া',
  w: 'ি',
  x: 'ী',
  y: 'ু',
  z: 'ূ',
  '~': 'ূ',
  '‡': 'ে',
  '†': 'ে',
  'ˆ': 'ৈ',
  '‰': 'ৈ',
  'Š': 'ৗ',
  '&': '্',
  '©': 'র্',
  '|': '।',
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

export function isBijoyFontName(fontName?: string): boolean {
  return Boolean(fontName && BIJOY_FONT_NAME_RE.test(fontName));
}

/**
 * Heuristically detects legacy Bijoy ANSI Bengali strings even when a PDF renames
 * embedded subset fonts to generic IDs like `g_d0_f1`.
 */
export function looksLikeBijoyText(raw: string): boolean {
  if (!raw || raw.length < 3) return false;
  // Already contains Unicode Bengali/Indic/Arabic/CJK -> NOT Bijoy ANSI
  if (/[\u0900-\u0DFF\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/.test(raw)) {
    return false;
  }
  // Characteristic Bijoy control/glyph markers (`‡`, `†`, `¨`, `©`, `Ö`, `~`, `w`+consonant, `v` after consonant)
  const bijoyMarks = (raw.match(/[‡†ˆ‰Š¨©ª«Öÿ¶ÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþ¯]/g) ?? []).length;
  if (bijoyMarks >= 2) return true;
  if (bijoyMarks >= 1 && /[A-Za-z][vxyz&`_|][A-Za-z]/.test(raw)) return true;
  // Classic Bijoy word fragments without high-bit glyphs (e.g. "Avwg", "evsjv", "Aa¨vq", "m~PxcÎ", "f~wgKv")
  if (/(?:Av[a-z]|evsjv|Aa¨vq|m~Px|f~wgKv|cÖ_g|c„ôv|ce©|LÐ|cwi‡”Q`)/.test(raw)) {
    return true;
  }
  return false;
}

/**
 * Converts a Bijoy Classic ANSI string into clean, properly ordered Unicode Bengali.
 */
export function convertBijoyToUnicode(input: string): string {
  if (!input) return '';
  let out = '';
  let i = 0;

  while (i < input.length) {
    let matched = false;
    for (const [src, dst] of BIJOY_MULTI_MAP) {
      if (input.startsWith(src, i)) {
        out += dst;
        i += src.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const ch = input[i];
    out += BIJOY_SINGLE_MAP[ch] ?? ch;
    i++;
  }

  return repairBengaliUnicodeOrder(out, true);
}

const BN_CONSONANT = '[\u0995-\u09B9\u09DC-\u09DF]';
const BN_CLUSTER = `(?:${BN_CONSONANT}(?:\u09CD${BN_CONSONANT})*)`;

/**
 * Repairs visual-order Bengali Unicode quirks emitted by PDF generators & Bijoy conversions:
 * - Joins split two-part vowels (`ে` + `া` -> `ো`, `ে` + `ৗ` -> `ৌ`)
 * - Composes nukta consonants (`ড়`, `ঢ়`, `য়`)
 * - Moves visual-order pre-base matras (`ি`, `ে`, `ৈ`) placed before a consonant cluster
 * - Moves trailing Bijoy reph (`র্`) before the preceding consonant cluster when `aggressiveVisualFix` is true
 */
export function repairBengaliUnicodeOrder(
  input: string,
  aggressiveVisualFix = false
): string {
  let text = input
    .normalize('NFC')
    // Compose explicit Bengali nukta forms
    .replace(/\u09A1\u09BC/g, '\u09DC')
    .replace(/\u09A2\u09BC/g, '\u09DD')
    .replace(/\u09AF\u09BC/g, '\u09DF');

  if (aggressiveVisualFix) {
    // In Bijoy visual streams, pre-base matra (`ি`, `ে`, `ৈ`) sits directly before its consonant cluster
    text = text.replace(
      new RegExp(`([\u09BF\u09C7\u09C8])(${BN_CLUSTER})`, 'g'),
      '$2$1'
    );
    // In Bijoy, reph (`©` -> `র্`) is typed AFTER the consonant cluster (e.g. `ধমর্` -> `ধর্ম`)
    text = text.replace(
      new RegExp(`(${BN_CLUSTER}[\u09BE-\u09CC]*)(\u09B0\u09CD)(?!${BN_CONSONANT})`, 'g'),
      '$2$1'
    );
  } else {
    // Safe mode for Unicode PDFs: repair ORPHANED pre-base matras BEFORE stripping whitespace
    // so word spaces like `ও িবশ্ব` become `ও বিশ্ব` instead of merging words!
    text = text.replace(
      new RegExp(
        `(?<![\u0995-\u09B9\u09DC-\u09DF])(?<!\u09CD)([\u09BF\u09C7\u09C8])(${BN_CLUSTER})`,
        'g'
      ),
      '$2$1'
    );
    // Safe mode for Devanagari orphaned pre-base `ि` (\u093F)
    text = text.replace(
      /(?<![\u0915-\u0939\u0958-\u095F])(?<!\u094D)(\u093F)([\u0915-\u0939\u0958-\u095F](?:\u094D[\u0915-\u0939\u0958-\u095F])*)/g,
      '$2$1'
    );
  }

  // Remove accidental spaces right before combining marks or after hasanta/virama
  text = text
    .replace(/\s+([\p{M}])/gu, '$1')
    .replace(/(\u09CD|\u094D|\u0B4D|\u0C4D|\u0D4D)\s+/g, '$1');

  // Rejoin split two-part Bengali vowel signs: ে + া -> ো, ে + ৗ -> ৌ
  text = text
    .replace(/\u09C7\u09BE/g, '\u09CB')
    .replace(/\u09C7\u09D7/g, '\u09CC')
    // Also repair `ে` + consonant + `া` / `ৗ` when split across a cluster
    .replace(
      new RegExp(`(?<![\u0995-\u09B9\u09DC-\u09DF])(?<!\u09CD)\u09C7(${BN_CLUSTER})\u09BE`, 'g'),
      '$1\u09CB'
    )
    .replace(
      new RegExp(`(?<![\u0995-\u09B9\u09DC-\u09DF])(?<!\u09CD)\u09C7(${BN_CLUSTER})\u09D7`, 'g'),
      '$1\u09CC'
    );

  return text;
}
