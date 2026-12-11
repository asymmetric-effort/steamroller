# Diagnostics

Steamroller produces structured diagnostic messages with five parts:
what, where, context, why, and how to fix.

## Message Format

Every diagnostic includes:

1. **What** — Concise description of the issue
2. **Where** — File path, line number, column number
3. **Context** — Source code with caret pointing to the exact location
4. **Why** — Explanation of impact
5. **Fix** — Concrete suggestion

## Diagnostic Codes

| Code  | Name                  | Description                      |
| ----- | --------------------- | -------------------------------- |
| SR001 | EVAL                  | Use of `eval()`                  |
| SR002 | FUNCTION_CONSTRUCTOR  | Use of `new Function()`          |
| SR003 | WITH_STATEMENT        | Use of `with` statement          |
| SR004 | DYNAMIC_IMPORT        | Non-literal `import()` argument  |
| SR005 | DYNAMIC_REQUIRE       | Non-literal `require()` argument |
| SR006 | COMPUTED_EXPORTS      | Computed property on `exports`   |
| SR007 | TOP_LEVEL_SIDE_EFFECT | Side effect at module top level  |
| SR008 | CIRCULAR_DEPENDENCY   | Circular import chain            |
| SR009 | MISSING_EXPORT        | Referenced export not found      |
| SR010 | UNRESOLVED_IMPORT     | Module could not be resolved     |

## Verbosity Levels

| Flag        | Level   | Shows                    |
| ----------- | ------- | ------------------------ |
| `--quiet`   | quiet   | Errors only              |
| (default)   | normal  | Errors + warnings        |
| `--verbose` | verbose | Errors + warnings + info |

## Suppressing Warnings

Dynamic code warnings can be suppressed per-file or per-package:

```ts
await rollup({
  input: "src/main.ts",
  suppressDynamicWarnings: ["legacy-pkg", "node_modules/old-lib"],
});
```

## CI Integration

Diagnostics output is deterministic (sorted by file:line) and uses plain-text
mode when stdout is not a TTY, making it suitable for CI log parsing.

The `--analyze` flag produces a full bundle analysis report:

```bash
steamroller src/main.ts --analyze        # terminal table
steamroller src/main.ts --analyze json   # JSON file
steamroller src/main.ts --analyze html   # interactive HTML treemap
```
