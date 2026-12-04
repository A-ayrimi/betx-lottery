import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const dictionaryDir = path.resolve("src/i18n/dictionaries");
const source = fs.readFileSync(path.join(dictionaryDir, "fa.ts"), "utf8");

const TECHNICAL_TERM_ALLOWLIST = [
  "BETX",
  "USDC",
  "SPL",
  "SHA-256",
  "HMAC-SHA256",
  "KYC",
  "QR",
  "TXID",
  "Phantom",
  "Trust Wallet",
  "Solscan",
  "Android",
  "iOS",
  "Windows",
  "macOS",
  "Linux",
];

const CORRUPTED_TEXT = [
  "ytuworthy",
  "Approval_si",
  "NMRM",
  "_public rtistest",
  "invitado",
  "triggerxd",
  "نمی-born",
];

function loadDictionary(name) {
  const filename = path.join(dictionaryDir, `${name}.ts`);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const cjsModule = { exports: {} };
  vm.runInNewContext(output, { module: cjsModule, exports: cjsModule.exports });
  return cjsModule.exports[name];
}

function inspect(value, prefix = "", result = { leaves: new Map(), arrays: new Map() }) {
  if (Array.isArray(value)) {
    result.arrays.set(prefix, value.length);
    value.forEach((item, index) => inspect(item, `${prefix}[${index}]`, result));
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      inspect(child, prefix ? `${prefix}.${key}` : key, result);
    }
  } else {
    result.leaves.set(prefix, value);
  }
  return result;
}

function placeholders(value) {
  return [...new Set(String(value).match(/\{\w+\}/g) ?? [])].sort();
}

const en = inspect(loadDictionary("en"));
const fa = inspect(loadDictionary("fa"));

test("Persian dictionary is explicit and does not inherit English values", () => {
  assert.doesNotMatch(source, /\.\.\s*en\b/);
  assert.doesNotMatch(source, /from\s*["']\.\/en["']/);
  assert.equal(fa.leaves.size, en.leaves.size);
  for (const [key, value] of fa.leaves) {
    assert.ok(typeof value === "string", `${key} must be a string`);
    assert.notEqual(value.trim(), "", `${key} must not be empty`);
  }
});

test("Persian dictionary matches English keys and array lengths", () => {
  assert.deepEqual([...fa.leaves.keys()].sort(), [...en.leaves.keys()].sort());
  assert.deepEqual([...fa.arrays.entries()].sort(), [...en.arrays.entries()].sort());
  assert.equal(fa.arrays.get("faq.items"), 7);
});

test("Persian interpolation placeholders match English", () => {
  for (const [key, value] of fa.leaves) {
    assert.deepEqual(
      placeholders(value),
      placeholders(en.leaves.get(key)),
      `${key} placeholders differ`,
    );
  }
});

test("known corrupted fragments are absent; technical terms are explicitly allowlisted", () => {
  const values = [...fa.leaves.values()].join("\n");
  for (const fragment of CORRUPTED_TEXT) {
    assert.ok(!values.includes(fragment), `corrupted fragment remains: ${fragment}`);
  }
  for (const term of TECHNICAL_TERM_ALLOWLIST) {
    assert.ok(values.includes(term), `allowlisted technical term is undocumented in values: ${term}`);
  }
});
