import { KitError, getPath } from "./util";

/**
 * Deliberately small template language for module and starter files:
 *
 *   {{ dot.path }}                         value substitution (missing value = error)
 *   {{#if dot.path=value}} … {{else}} … {{/if}}   conditional, not nestable
 *   {{#if dot.path!=value}} … {{/if}}
 *
 * Anything else — JSX `style={{ … }}`, Dart `${…}` — passes through untouched.
 * Unknown variables fail loudly so a typo cannot ship an empty string.
 */
const blockPattern = /\{\{#if\s+([a-zA-Z0-9_.]+)\s*(!?=)\s*([^}\s]*)\s*\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}\n?/g;
const valuePattern = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)*)\s*\}\}/g;

export function evaluateCondition(condition: string, context: Record<string, unknown>): boolean {
  const match = condition.match(/^\s*([a-zA-Z0-9_.]+)\s*(!?=)\s*(.*?)\s*$/);
  if (!match) throw new KitError(`Invalid condition: ${condition}`);
  const [, path, operator, expected] = match;
  const actual = getPath(context, path!);
  const equal = String(actual ?? "") === expected;
  return operator === "=" ? equal : !equal;
}

export function render(template: string, context: Record<string, unknown>, label: string): string {
  const withBlocks = template.replace(
    blockPattern,
    (_all, path: string, operator: string, expected: string, whenTrue: string, whenFalse?: string) =>
      // A tag on its own line leaves a newline at the start of its branch; drop it.
      (evaluateCondition(`${path}${operator}${expected}`, context) ? whenTrue : (whenFalse ?? "")).replace(/^\n/, "")
  );
  if (/\{\{#if|\{\{\/if\}\}|\{\{else\}\}/.test(withBlocks)) {
    throw new KitError(`${label}: unbalanced or nested {{#if}} block`);
  }
  return withBlocks.replace(valuePattern, (_all, path: string) => {
    const value = getPath(context, path);
    if (value === undefined || value === null || typeof value === "object") {
      throw new KitError(`${label}: template value "${path}" is not defined`);
    }
    return String(value);
  });
}
