'use strict';

/** Small helpers for deterministic code emission. */

class GenerationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'GenerationError';
    this.details = details;
  }
}

/** JSON with object keys sorted recursively - stable output regardless of input key order. */
function stableJson(value, indent = 2) {
  const sortKeys = (v) => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      return Object.keys(v)
        .sort()
        .reduce((acc, k) => {
          acc[k] = sortKeys(v[k]);
          return acc;
        }, {});
    }
    return v;
  };
  return JSON.stringify(sortKeys(value), null, indent);
}

/** Single-line JS literal (stable) for embedding in generated code. */
const lit = (value) => stableJson(value === undefined ? null : value, 0);
const q = (text) => JSON.stringify(String(text));

const words = (text) =>
  String(text)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
const toPascal = (text) =>
  words(text)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('') || 'X';
const toCamel = (text) => {
  const p = toPascal(text);
  return p.charAt(0).toLowerCase() + p.slice(1);
};
const toKebab = (text) =>
  words(text)
    .map((w) => w.toLowerCase())
    .join('-');

/** Valid JS identifier from a camel-cased base; prefixes "_" if it starts with a digit. */
const safeIdent = (text) => (/^[0-9]/.test(text) ? `_${text}` : text);

const indentLines = (text, spaces) =>
  text
    .split('\n')
    .map((l) => (l ? ' '.repeat(spaces) + l : l))
    .join('\n');

/** Escapes a value for use inside a JSX string attribute; falls back to an expression container. */
function jsxAttr(name, value) {
  if (typeof value === 'string' && !/["{}<>\n\\]/.test(value)) return `${name}="${value}"`;
  if (value === true) return name;
  return `${name}={${lit(value)}}`;
}

module.exports = { GenerationError, stableJson, lit, q, toPascal, toCamel, toKebab, safeIdent, indentLines, jsxAttr };
