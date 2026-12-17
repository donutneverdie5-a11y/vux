/**
 * Offline zero-dependency Vietnamese Physics LaTeX-to-HTML renderer.
 * Safely escapes HTML first, then converts common physics math expressions
 * ($...$, $$...$$, \frac, \sqrt, \vec, Greek symbols, ^, _, \int, \sum) into clean semantic HTML.
 */

const GREEK_AND_SYMBOLS = {
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\Gamma': 'Γ',
  '\\delta': 'δ',
  '\\Delta': 'Δ',
  '\\varepsilon': 'ε',
  '\\epsilon': 'ϵ',
  '\\zeta': 'ζ',
  '\\eta': 'η',
  '\\theta': 'θ',
  '\\Theta': 'Θ',
  '\\lambda': 'λ',
  '\\Lambda': 'Λ',
  '\\mu': 'μ',
  '\\nu': 'ν',
  '\\xi': 'ξ',
  '\\pi': 'π',
  '\\Pi': 'Π',
  '\\rho': 'ρ',
  '\\sigma': 'σ',
  '\\Sigma': 'Σ',
  '\\tau': 'τ',
  '\\varphi': 'φ',
  '\\phi': 'φ',
  '\\Phi': 'Φ',
  '\\chi': 'χ',
  '\\psi': 'ψ',
  '\\Psi': 'Ψ',
  '\\omega': 'ω',
  '\\Omega': 'Ω',
  '\\hbar': 'ℏ',
  '\\infty': '∞',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\pm': '±',
  '\\mp': '∓',
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\approx': '≈',
  '\\sim': '∼',
  '\\neq': '≠',
  '\\ne': '≠',
  '\\leq': '≤',
  '\\le': '≤',
  '\\geq': '≥',
  '\\ge': '≥',
  '\\equiv': '≡',
  '\\propto': '∝',
  '\\rightarrow': '→',
  '\\to': '→',
  '\\Rightarrow': '⇒',
  '\\leftrightarrow': '↔',
  '\\Leftrightarrow': '⇔',
  '\\degree': '°',
  '\\circ': '°',
  '\\int': '∫',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\ell': 'ℓ',
  '\\langle': '⟨',
  '\\rangle': '⟩',
  '\\quad': ' ',
  '\\qquad': '  ',
  '\\,': ' ',
  '\\;': ' ',
  '\\!': '',
  '\\sin': 'sin',
  '\\cos': 'cos',
  '\\tan': 'tan',
  '\\cot': 'cot',
  '\\ln': 'ln',
  '\\log': 'log',
  '\\lg': 'lg',
  '\\exp': 'exp',
  '\\max': 'max',
  '\\min': 'min',
  '\\lim': 'lim'
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readBracedGroup(str, startIdx) {
  if (str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

function replaceCommandWithArg(input, cmd, renderFn) {
  let out = '';
  let i = 0;
  while (i < input.length) {
    if (input.startsWith(cmd, i)) {
      let j = i + cmd.length;
      while (j < input.length && input[j] === ' ') j++;
      const g = readBracedGroup(input, j);
      if (g) {
        out += renderFn(g.content);
        i = g.endIdx;
        continue;
      }
    }
    out += input[i];
    i++;
  }
  return out;
}

function replaceFrac(input) {
  let out = '';
  let i = 0;
  while (i < input.length) {
    if (input.startsWith('\\frac', i) || input.startsWith('\\dfrac', i) || input.startsWith('\\tfrac', i)) {
      const cmdLen = input.startsWith('\\frac', i) ? 5 : 6;
      let j = i + cmdLen;
      while (j < input.length && input[j] === ' ') j++;
      const num = readBracedGroup(input, j);
      if (num) {
        let k = num.endIdx;
        while (k < input.length && input[k] === ' ') k++;
        const den = readBracedGroup(input, k);
        if (den) {
          out += `<span class="m-frac"><span class="m-num">${renderLatexCore(num.content)}</span><span class="m-den">${renderLatexCore(den.content)}</span></span>`;
          i = den.endIdx;
          continue;
        }
      }
    }
    out += input[i];
    i++;
  }
  return out;
}

function renderLatexCore(escapedLatex) {
  let s = escapedLatex;
  // Clean \left, \right, and shorthand \sqrt2 -> \sqrt{2}
  s = s.replace(/\\left\s*/g, '').replace(/\\right\s*/g, '');
  s = s.replace(/\\sqrt(?![A-Za-z{])\s*([A-Za-z0-9])/g, '\\sqrt{$1}');
  // Handle \text{...}, \mathrm{...}, \mathbf{...}
  s = replaceCommandWithArg(s, '\\text', (c) => `<span class="m-text">${c}</span>`);
  s = replaceCommandWithArg(s, '\\mathrm', (c) => `<span class="m-text">${c.replace(/&quot;|\\ /g, ' ').trim()}</span>`);
  s = replaceCommandWithArg(s, '\\mathcal', (c) => `<span class="m-cal">${c}</span>`);
  s = replaceCommandWithArg(s, '\\mathbf', (c) => `<strong>${renderLatexCore(c)}</strong>`);
  s = replaceCommandWithArg(s, '\\overrightarrow', (c) => `<span class="m-vec">${renderLatexCore(c)}</span>`);
  s = replaceCommandWithArg(s, '\\vec', (c) => `<span class="m-vec">${renderLatexCore(c)}</span>`);
  s = replaceCommandWithArg(s, '\\xrightarrow', (c) => `<span class="m-arrow-top">→<sup>${renderLatexCore(c)}</sup></span>`);
  s = replaceCommandWithArg(s, '\\overline', (c) => `<span class="m-bar">${renderLatexCore(c)}</span>`);
  s = replaceCommandWithArg(s, '\\hat', (c) => `<span class="m-hat">${renderLatexCore(c)}</span>`);
  // Recursive fractions & square roots
  s = replaceFrac(s);
  s = replaceCommandWithArg(s, '\\sqrt', (c) => `<span class="m-sqrt"><span class="m-radicand">${renderLatexCore(c)}</span></span>`);

  // Replace known TeX symbol commands (longest keys first to avoid prefix collision like \le vs \left)
  const keys = Object.keys(GREEK_AND_SYMBOLS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const val = GREEK_AND_SYMBOLS[key];
    // Match command not followed by ASCII letters
    const escKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`${escKey}(?![A-Za-z])`, 'g');
    s = s.replace(re, val);
  }

  // Handle superscripts ^{...} and ^x, subscripts _{...} and _x
  s = s.replace(/\^\{([^{}]+)\}/g, (_, inner) => `<sup>${renderLatexCore(inner)}</sup>`);
  s = s.replace(/_\{([^{}]+)\}/g, (_, inner) => `<sub>${renderLatexCore(inner)}</sub>`);
  s = s.replace(/\^([A-Za-z0-9+\-°])/g, '<sup>$1</sup>');
  s = s.replace(/_([A-Za-z0-9+\-])/g, '<sub>$1</sub>');

  // Remove remaining harmless braces used for grouping like {-} or empty {}
  s = s.replace(/\{\}/g, '');
  s = s.replace(/\{([^{}]+)\}/g, '$1');
  return s;
}

export function formatViNumber(num, maxDecimals = 2) {
  if (!Number.isFinite(num)) return '0';
  const factor = 10 ** maxDecimals;
  const r = Math.round((num + Number.EPSILON) * factor) / factor;
  const s = Number.isInteger(r) ? String(r) : String(r);
  return s.replace('.', ',');
}

/**
 * Renders text that may contain $$...$$, $...$, \(...\), \[...\],
 * or un-delimited raw LaTeX expressions (common in VMLU/datasets).
 */
export function renderPhysicsText(rawText) {
  if (!rawText) return '';
  let text = escapeHtml(rawText);

  // Normalize \(...\) and \[...\] to $...$ and $$...$$
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => `$$${expr}$$`);
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => `$${expr}$`);

  // Split by $$...$$ or $...$ so already-rendered HTML is never re-parsed
  const tokenRe = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const parts = text.split(tokenRe);
  const rendered = parts.map((part) => {
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      return `<div class="math-block">${renderLatexCore(part.slice(2, -2).trim())}</div>`;
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return `<span class="math-inline">${renderLatexCore(part.slice(1, -1))}</span>`;
    }
    // Plain text segment: check for raw un-delimited LaTeX snippets
    let plain = part;
    if (/\\(frac|dfrac|sqrt|pi|omega|lambda|Delta|vec|overrightarrow|alpha|beta|varphi|theta|mu|rho|sigma|Omega|Phi|times|cdot|hbar|partial|int|sum|sin|cos|tan)/.test(plain)) {
      plain = plain.replace(
        /(^|[\s(:=])((?:[A-Za-z0-9_^{}=+\-*/.,]*\\(?:frac|dfrac|sqrt|pi|omega|lambda|Delta|vec|overrightarrow|alpha|beta|varphi|theta|mu|rho|sigma|Omega|Phi|times|cdot|hbar|partial|int|sum|sin|cos|tan|leq|geq|approx|pm)[A-Za-z0-9_^{}=+\-*/.,\\{}\s]*)+)/g,
        (_, lead, expr) => `${lead}<span class="math-inline">${renderLatexCore(expr.trim())}</span>`
      );
    }
    plain = plain.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    plain = plain.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
    return plain.replace(/\n/g, '<br>');
  });

  return rendered.join('');
}
