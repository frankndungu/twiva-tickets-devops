import MagicString from 'magic-string';
import type { Plugin } from 'vite';

/**
 * With emitDecoratorMetadata, the transpiler records each injected type as
 *
 *   _decorateMetadata("design:paramtypes", [typeof EventsService === "undefined" ? Object : EventsService])
 *
 * The `Object` side exists only for types that vanish at run time (interfaces),
 * so for a real class it can never run, and v8 counts it as an uncovered
 * branch in the source file it maps back to. That code is not in the source:
 * this plugin marks exactly that generated pattern with a v8 ignore hint, so
 * branch coverage measures the branches developers actually wrote.
 * Used by Vitest only; it does not touch the build.
 */
const GENERATED_GUARD = /typeof (\w+) === "undefined" \? Object : \1\b/g;

export function ignoreDecoratorMetadataGuards(): Plugin {
  return {
    name: 'ignore-decorator-metadata-guards',
    enforce: 'post',
    transform(code, id) {
      if (!id.endsWith('.ts') || !code.includes('_decorateMetadata')) return;
      const s = new MagicString(code);
      for (const match of code.matchAll(GENERATED_GUARD)) {
        s.prependLeft(match.index, '/* v8 ignore next */ ');
      }
      if (!s.hasChanged()) return;
      return { code: s.toString(), map: s.generateMap({ hires: true }) };
    },
  };
}
