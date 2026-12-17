/**
 * Formula language for actions (FR-WF-002 Condition, and `formula` values).
 *
 * The same file runs in generated apps, in the Studio's browser preview and in the save-time validator,
 * so a formula gives the same result everywhere (AC-WF-001). It has no imports and never uses eval.
 *
 *   quantity > 0 and status = 'OPEN'          component values by component name
 *   orderForm.value, ordersGrid.rows          a component property
 *   vars.selectedOrderId                      screen variable (id without "var_")
 *   app.cart, count(app.cart)                 app variable, shared by all screens (Increment 81)
 *   params.orderId                            screen parameter
 *   event.row.OrderID                         data passed by the event that started the action
 *   error.message                             why the last step failed (after an onError edge)
 *   isEmpty(notes) ? 'none' : upper(trim(notes))
 *
 * Operators: + - * / %, = == != <> < <= > >=, and && or || not !, ? :, ( ), .name and [index].
 * "+" adds when both sides are numbers (or numeric text) and joins text otherwise.
 */

export const MAX_FORMULA_LENGTH = 500;
const MAX_DEPTH = 40;
const NAMESPACES = ['vars', 'app', 'params', 'event', 'error'];
const KEYWORDS = { true: true, false: false, null: null };
const WORD_OPERATORS = { and: '&&', or: '||', not: '!' };
const BLOCKED_KEYS = ['__proto__', 'prototype', 'constructor'];

export class FormulaError extends Error {
  constructor(message, index) {
    super(message);
    this.name = 'FormulaError';
    this.index = index;
  }
}

// ------------------------------------------------------------------ helpers
const isBlank = (v) => v === null || v === undefined;
const numericText = (v) => typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));
const isNumberLike = (v) => (typeof v === 'number' && Number.isFinite(v)) || numericText(v);
const toNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (numericText(v)) return Number(v);
  return null;
};
const toText = (v) => {
  if (isBlank(v)) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};
const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Truthiness used by conditions, and, or, not and ? :. Empty text, 0, null and empty lists are false. */
export function isTruthy(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  return Boolean(v);
}

/** "=": numbers compare by value (5 = '5'), null = undefined, otherwise same value and type of text. */
export function looseEquals(a, b) {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  if (isNumberLike(a) && isNumberLike(b)) return toNumber(a) === toNumber(b);
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

function compare(a, b) {
  if (isNumberLike(a) && isNumberLike(b)) return toNumber(a) - toNumber(b);
  const x = toText(a);
  const y = toText(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const sumOf = (list, field) => (Array.isArray(list) ? list : []).reduce((total, item) => total + (toNumber(field ? item && item[field] : item) || 0), 0);

// ---- list helpers (Increment 81). They never change the list they get: each returns a new list,
// which a Set variable step stores, e.g. app.cart = addOrIncrease(app.cart, event.row, 'ItemID', 'Qty').
const MAX_LIST_ITEMS = 1000;
const asList = (v) => (Array.isArray(v) ? v : []);
const fieldName = (f) => {
  const k = toText(f);
  if (!k || BLOCKED_KEYS.includes(k)) throw new FormulaError(`"${k}" cannot be used as a field name.`, 0);
  return k;
};
const asItem = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const sameKey = (item, keyField, key) => asItem(item) !== null && looseEquals(item[keyField], key);
const limited = (list) => {
  if (list.length > MAX_LIST_ITEMS) throw new FormulaError(`A list can hold at most ${MAX_LIST_ITEMS} items.`, 0);
  return list;
};
const stepOf = (v) => (toNumber(v) === null ? 1 : toNumber(v));

/** Functions a formula may call. Names are case-sensitive. */
export const FORMULA_FUNCTIONS = {
  isEmpty: { min: 1, max: 1, fn: (v) => isBlank(v) || v === '' || (Array.isArray(v) && v.length === 0) },
  len: { min: 1, max: 1, fn: (v) => (Array.isArray(v) ? v.length : toText(v).length) },
  number: { min: 1, max: 1, fn: (v) => toNumber(v) },
  text: { min: 1, max: 1, fn: (v) => toText(v) },
  lower: { min: 1, max: 1, fn: (v) => toText(v).toLowerCase() },
  upper: { min: 1, max: 1, fn: (v) => toText(v).toUpperCase() },
  trim: { min: 1, max: 1, fn: (v) => toText(v).trim() },
  contains: {
    min: 2,
    max: 2,
    fn: (a, b) => (Array.isArray(a) ? a.some((x) => looseEquals(x, b)) : toText(a).toLowerCase().includes(toText(b).toLowerCase())),
  },
  round: {
    min: 1,
    max: 2,
    fn: (v, digits = 0) => {
      const n = toNumber(v);
      if (n === null) return null;
      const f = 10 ** (toNumber(digits) || 0);
      return Math.round(n * f) / f;
    },
  },
  abs: { min: 1, max: 1, fn: (v) => (toNumber(v) === null ? null : Math.abs(toNumber(v))) },
  min: { min: 1, max: 20, fn: (...v) => (v.map(toNumber).some((n) => n === null) ? null : Math.min(...v.map(toNumber))) },
  max: { min: 1, max: 20, fn: (...v) => (v.map(toNumber).some((n) => n === null) ? null : Math.max(...v.map(toNumber))) },
  sum: { min: 1, max: 2, fn: (list, field) => sumOf(list, field) },
  // Lists (Increment 81)
  count: { min: 1, max: 1, fn: (list) => asList(list).length },
  sumProduct: {
    min: 3,
    max: 3,
    fn: (list, a, b) => {
      const fa = fieldName(a);
      const fb = fieldName(b);
      return asList(list).reduce((total, item) => total + (toNumber(asItem(item) ? item[fa] : null) || 0) * (toNumber(asItem(item) ? item[fb] : null) || 0), 0);
    },
  },
  emptyList: { min: 0, max: 0, fn: () => [] },
  addItem: { min: 2, max: 2, fn: (list, item) => limited([...asList(list), item]) },
  addOrIncrease: {
    min: 4,
    max: 5,
    fn: (list, item, keyField, qtyField, step) => {
      const k = fieldName(keyField);
      const q = fieldName(qtyField);
      const by = stepOf(step);
      if (!asItem(item)) throw new FormulaError('addOrIncrease needs an item with fields, e.g. event.row.', 0);
      const items = asList(list);
      if (items.some((x) => sameKey(x, k, item[k]))) return items.map((x) => (sameKey(x, k, item[k]) ? { ...x, [q]: (toNumber(x[q]) || 0) + by } : x));
      return limited([...items, { ...item, [q]: by }]);
    },
  },
  decreaseOrRemove: {
    min: 4,
    max: 5,
    fn: (list, key, keyField, qtyField, step) => {
      const k = fieldName(keyField);
      const q = fieldName(qtyField);
      const by = stepOf(step);
      return asList(list)
        .map((x) => (sameKey(x, k, key) ? { ...x, [q]: (toNumber(x[q]) || 0) - by } : x))
        .filter((x) => !(sameKey(x, k, key) && (toNumber(x[q]) || 0) <= 0));
    },
  },
  removeItem: {
    min: 3,
    max: 3,
    fn: (list, key, keyField) => {
      const k = fieldName(keyField);
      return asList(list).filter((x) => !sameKey(x, k, key));
    },
  },
  setItemField: {
    min: 5,
    max: 5,
    fn: (list, key, keyField, field, value) => {
      const k = fieldName(keyField);
      const f = fieldName(field);
      return asList(list).map((x) => (sameKey(x, k, key) ? { ...x, [f]: value } : x));
    },
  },
  findItem: {
    min: 3,
    max: 3,
    fn: (list, key, keyField) => {
      const k = fieldName(keyField);
      return asList(list).find((x) => sameKey(x, k, key)) ?? null;
    },
  },
  filterItems: {
    min: 3,
    max: 3,
    fn: (list, field, value) => {
      const f = fieldName(field);
      return asList(list).filter((x) => asItem(x) !== null && looseEquals(x[f], value));
    },
  },
  withField: {
    min: 3,
    max: 3,
    fn: (item, field, value) => ({ ...(asItem(item) || {}), [fieldName(field)]: value }),
  },
  coalesce: { min: 1, max: 20, fn: (...v) => v.find((x) => !isBlank(x) && x !== '') ?? null },
  today: { min: 0, max: 0, fn: () => localDate(new Date()) },
  now: {
    min: 0,
    max: 0,
    fn: () => {
      const d = new Date();
      return `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
  },
};

// ------------------------------------------------------------------ tokenizer
function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
    } else if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] || ''))) {
      const m = /^(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
      tokens.push({ k: 'num', v: Number(m[0]), i });
      i += m[0].length;
    } else if (ch === "'" || ch === '"') {
      let j = i + 1;
      let out = '';
      while (j < text.length && text[j] !== ch) {
        if (text[j] === '\\' && j + 1 < text.length) {
          const next = text[j + 1];
          out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          j += 2;
        } else {
          out += text[j];
          j += 1;
        }
      }
      if (j >= text.length) throw new FormulaError('Text is missing its closing quote.', i);
      tokens.push({ k: 'str', v: out, i });
      i = j + 1;
    } else if (/[A-Za-z_$]/.test(ch)) {
      const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
      const word = m[0];
      if (Object.prototype.hasOwnProperty.call(KEYWORDS, word)) tokens.push({ k: 'lit', v: KEYWORDS[word], i });
      else if (Object.prototype.hasOwnProperty.call(WORD_OPERATORS, word)) tokens.push({ k: 'op', v: WORD_OPERATORS[word], i });
      else tokens.push({ k: 'id', v: word, i });
      i += word.length;
    } else {
      const two = text.slice(i, i + 2);
      const three = text.slice(i, i + 3);
      if (three === '===' || three === '!==') {
        tokens.push({ k: 'op', v: three === '===' ? '==' : '!=', i });
        i += 3;
      } else if (['==', '!=', '<>', '<=', '>=', '&&', '||'].includes(two)) {
        tokens.push({ k: 'op', v: two === '<>' ? '!=' : two, i });
        i += 2;
      } else if ('+-*/%<>!=?:().,[]'.includes(ch)) {
        tokens.push({ k: 'op', v: ch === '=' ? '==' : ch, i });
        i += 1;
      } else {
        throw new FormulaError(`Unexpected character "${ch}".`, i);
      }
    }
  }
  tokens.push({ k: 'end', i: text.length });
  return tokens;
}

// ------------------------------------------------------------------ parser
const BINARY = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];

/** Parses formula text into a syntax tree. Throws FormulaError with the character index. */
export function parseFormula(text) {
  if (typeof text !== 'string' || !text.trim()) throw new FormulaError('The formula is empty.', 0);
  if (text.length > MAX_FORMULA_LENGTH) throw new FormulaError(`A formula can have at most ${MAX_FORMULA_LENGTH} characters.`, MAX_FORMULA_LENGTH);
  const tokens = tokenize(text);
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek().k === 'op' && peek().v === v;
  const expect = (v, what) => {
    if (!isOp(v)) throw new FormulaError(`Expected ${what || `"${v}"`}.`, peek().i);
    pos += 1;
  };
  const enter = () => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new FormulaError('The formula is nested too deeply.', peek().i);
  };

  const parseExpr = () => {
    enter();
    const test = parseBinary(0);
    let node = test;
    if (isOp('?')) {
      pos += 1;
      const a = parseExpr();
      expect(':', '":" in "condition ? a : b"');
      const b = parseExpr();
      node = { t: 'cond', test, a, b };
    }
    depth -= 1;
    return node;
  };

  const parseBinary = (level) => {
    if (level >= BINARY.length) return parseUnary();
    let left = parseBinary(level + 1);
    while (peek().k === 'op' && BINARY[level].includes(peek().v)) {
      const op = peek().v;
      pos += 1;
      const right = parseBinary(level + 1);
      left = { t: 'bin', op, l: left, r: right };
    }
    return left;
  };

  const parseUnary = () => {
    if (isOp('!') || isOp('-') || isOp('+')) {
      const op = peek().v;
      pos += 1;
      enter();
      const arg = parseUnary();
      depth -= 1;
      return { t: 'unary', op, arg };
    }
    return parsePostfix();
  };

  const parsePostfix = () => {
    let node = parsePrimary();
    for (;;) {
      if (isOp('.')) {
        pos += 1;
        if (peek().k !== 'id' && peek().k !== 'lit') throw new FormulaError('Expected a property name after ".".', peek().i);
        const name = peek().k === 'id' ? peek().v : String(peek().v);
        pos += 1;
        node = { t: 'member', obj: node, key: { t: 'lit', v: name } };
      } else if (isOp('[')) {
        pos += 1;
        const key = parseExpr();
        expect(']');
        node = { t: 'member', obj: node, key };
      } else if (isOp('(')) {
        if (node.t !== 'ref') throw new FormulaError('Only built-in functions can be called.', peek().i);
        const fnName = node.name;
        if (!Object.prototype.hasOwnProperty.call(FORMULA_FUNCTIONS, fnName)) throw new FormulaError(`Unknown function "${fnName}".`, node.i);
        pos += 1;
        const args = [];
        if (!isOp(')')) {
          args.push(parseExpr());
          while (isOp(',')) {
            pos += 1;
            args.push(parseExpr());
          }
        }
        expect(')', '")" to close the function call');
        const spec = FORMULA_FUNCTIONS[fnName];
        if (args.length < spec.min || args.length > spec.max) {
          const n = spec.min === spec.max ? `${spec.min}` : `${spec.min} to ${spec.max}`;
          throw new FormulaError(`${fnName}() takes ${n} argument${spec.max === 1 ? '' : 's'}.`, node.i);
        }
        node = { t: 'call', fn: fnName, args, i: node.i };
      } else {
        return node;
      }
    }
  };

  const parsePrimary = () => {
    const tok = peek();
    if (tok.k === 'num' || tok.k === 'str' || tok.k === 'lit') {
      pos += 1;
      return { t: 'lit', v: tok.v };
    }
    if (tok.k === 'id') {
      pos += 1;
      return { t: 'ref', name: tok.v, i: tok.i };
    }
    if (isOp('(')) {
      pos += 1;
      const inner = parseExpr();
      expect(')', '")"');
      return inner;
    }
    if (tok.k === 'end') throw new FormulaError('The formula ends too early.', tok.i);
    throw new FormulaError(`Unexpected "${tok.v}".`, tok.i);
  };

  const tree = parseExpr();
  if (peek().k !== 'end') throw new FormulaError(`Unexpected "${peek().v}".`, peek().i);
  checkReferences(tree);
  return tree;
}

/** A bare function name or namespace on its own is almost always a mistake; report it at parse time. */
function checkReferences(node) {
  walk(node, (n, parent) => {
    if (n.t !== 'ref') return;
    const isCallee = parent && parent.t === 'call';
    if (!isCallee && Object.prototype.hasOwnProperty.call(FORMULA_FUNCTIONS, n.name) && !(parent && parent.t === 'member' && parent.obj === n))
      throw new FormulaError(`${n.name} is a function; write ${n.name}(...).`, n.i);
    if (NAMESPACES.includes(n.name) && n.name !== 'event' && n.name !== 'error' && !(parent && parent.t === 'member' && parent.obj === n))
      throw new FormulaError(`Write ${n.name}.<name>, for example ${n.name === 'vars' ? 'vars.total' : n.name === 'app' ? 'app.cartCount' : 'params.orderId'}.`, n.i);
  });
}

function walk(node, visit, parent = null) {
  if (!node || typeof node !== 'object') return;
  visit(node, parent);
  switch (node.t) {
    case 'member':
      walk(node.obj, visit, node);
      walk(node.key, visit, node);
      break;
    case 'call':
      node.args.forEach((a) => walk(a, visit, node));
      break;
    case 'unary':
      walk(node.arg, visit, node);
      break;
    case 'bin':
      walk(node.l, visit, node);
      walk(node.r, visit, node);
      break;
    case 'cond':
      walk(node.test, visit, node);
      walk(node.a, visit, node);
      walk(node.b, visit, node);
      break;
    default:
      break;
  }
}

/** Splits a member chain into its root reference and the literal key path, e.g. vars.total -> { root: 'vars', keys: ['total'] }. */
function chainOf(node) {
  const keys = [];
  let n = node;
  while (n.t === 'member') {
    keys.unshift(n.key.t === 'lit' ? n.key.v : undefined);
    n = n.obj;
  }
  return n.t === 'ref' ? { root: n.name, keys, i: n.i } : null;
}

/**
 * What a formula reads: [{ kind: 'component', name, property } | { kind: 'variable', name } | { kind: 'appVariable', name } | { kind: 'param', name } | { kind: 'event' }].
 * Used to check names when a design is saved and to show references in the Studio.
 */
export function formulaReferences(tree) {
  const refs = [];
  const seen = new Set();
  walk(tree, (n, parent) => {
    const isChainTop = (n.t === 'member' || n.t === 'ref') && !(parent && parent.t === 'member' && parent.obj === n);
    if (!isChainTop) return;
    const chain = chainOf(n);
    if (!chain) return;
    let ref;
    if (chain.root === 'vars') ref = { kind: 'variable', name: chain.keys[0] };
    else if (chain.root === 'app') ref = { kind: 'appVariable', name: chain.keys[0] };
    else if (chain.root === 'params') ref = { kind: 'param', name: chain.keys[0] };
    else if (chain.root === 'event') ref = { kind: 'event' };
    else if (chain.root === 'error') ref = { kind: 'error' };
    else ref = { kind: 'component', name: chain.root, property: chain.keys.length && chain.keys[0] !== undefined ? chain.keys[0] : 'value' };
    const key = JSON.stringify(ref);
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(ref);
    }
  });
  return refs;
}

/**
 * Checks formula text against what exists on the screen.
 * known: { components: Set(names), variables: Set(names without var_), params: Set(names), appVariables?: Set(names) }
 * Without known.appVariables any app.<name> is accepted (the project's list is checked when the app is generated).
 * Returns [] or a list of messages.
 */
export function checkFormula(text, known) {
  let tree;
  try {
    tree = parseFormula(text);
  } catch (error) {
    return [error.message];
  }
  const problems = [];
  formulaReferences(tree).forEach((r) => {
    if (r.kind === 'component' && known.components && !known.components.has(r.name)) problems.push(`Unknown name "${r.name}" (no component with that name).`);
    if (r.kind === 'variable' && (r.name === undefined || (known.variables && !known.variables.has(r.name))))
      problems.push(`Unknown variable "vars.${r.name ?? ''}".`);
    if (r.kind === 'appVariable' && (r.name === undefined || (known.appVariables && !known.appVariables.has(r.name))))
      problems.push(`Unknown app variable "app.${r.name ?? ''}" (App Settings > App variables).`);
    if (r.kind === 'param' && (r.name === undefined || (known.params && !known.params.has(r.name))))
      problems.push(`Unknown screen parameter "params.${r.name ?? ''}".`);
  });
  return problems;
}

// ------------------------------------------------------------------ evaluator
function readKey(value, key) {
  if (isBlank(value)) return undefined;
  const k = typeof key === 'number' ? key : toText(key);
  if (BLOCKED_KEYS.includes(k)) return undefined;
  if (typeof value === 'string') return k === 'length' ? value.length : undefined;
  if (typeof value !== 'object') return undefined;
  return Object.prototype.hasOwnProperty.call(value, k) ? value[k] : Array.isArray(value) && k === 'length' ? value.length : undefined;
}

/**
 * Evaluates a parsed formula.
 * scope: { component(name, property), variable(name), app?(name), param(name), event, error }
 */
export function evaluateFormula(tree, scope) {
  const ev = (n) => {
    switch (n.t) {
      case 'lit':
        return n.v;
      case 'ref':
      case 'member': {
        const chain = chainOf(n);
        if (chain && chain.keys.every((k) => k !== undefined)) return readChain(chain.root, chain.keys);
        // computed keys: evaluate step by step
        return readKey(ev(n.obj), ev(n.key));
      }
      case 'call':
        return FORMULA_FUNCTIONS[n.fn].fn(...n.args.map(ev));
      case 'unary': {
        const v = ev(n.arg);
        if (n.op === '!') return !isTruthy(v);
        const num = toNumber(v);
        if (num === null) return null;
        return n.op === '-' ? -num : num;
      }
      case 'bin':
        return binary(n);
      case 'cond':
        return isTruthy(ev(n.test)) ? ev(n.a) : ev(n.b);
      default:
        throw new FormulaError('Unsupported formula.', 0);
    }
  };

  const readChain = (root, keys) => {
    if (keys.some((k) => BLOCKED_KEYS.includes(k)) || BLOCKED_KEYS.includes(root)) return undefined;
    if (root === 'vars') return keys.slice(1).reduce(readKey, scope.variable(keys[0]));
    if (root === 'app') return keys.slice(1).reduce(readKey, scope.app ? scope.app(keys[0]) : undefined);
    if (root === 'params') return keys.slice(1).reduce(readKey, scope.param(keys[0]));
    if (root === 'event') return keys.reduce(readKey, scope.event);
    if (root === 'error') return keys.reduce(readKey, scope.error || null);
    if (keys.length === 0) return scope.component(root, 'value');
    return keys.slice(1).reduce(readKey, scope.component(root, keys[0]));
  };

  const binary = (n) => {
    if (n.op === '&&') return isTruthy(ev(n.l)) ? ev(n.r) : ev(n.l);
    if (n.op === '||') {
      const l = ev(n.l);
      return isTruthy(l) ? l : ev(n.r);
    }
    const l = ev(n.l);
    const r = ev(n.r);
    switch (n.op) {
      case '==':
        return looseEquals(l, r);
      case '!=':
        return !looseEquals(l, r);
      case '<':
        return compare(l, r) < 0;
      case '<=':
        return compare(l, r) <= 0;
      case '>':
        return compare(l, r) > 0;
      case '>=':
        return compare(l, r) >= 0;
      case '+':
        if (isNumberLike(l) && isNumberLike(r)) return toNumber(l) + toNumber(r);
        return toText(l) + toText(r);
      default: {
        const a = toNumber(l);
        const b = toNumber(r);
        if (a === null || b === null) return null;
        if (n.op === '-') return a - b;
        if (n.op === '*') return a * b;
        if (b === 0) return null; // division by zero gives "no value" rather than Infinity
        return n.op === '/' ? a / b : a % b;
      }
    }
  };

  return ev(tree);
}

const cache = new Map();
/** Parses (cached) and evaluates formula text. */
export function evaluateFormulaText(text, scope) {
  let tree = cache.get(text);
  if (!tree) {
    tree = parseFormula(text);
    if (cache.size > 500) cache.clear();
    cache.set(text, tree);
  }
  return evaluateFormula(tree, scope);
}
