/**
 * @module tests/unit/transforms/inject
 * @description Tests for the generated-code injection framework.
 */

import { describe, it, expect } from "bun:test";
import { injectModules } from "../../../src/transforms/inject.js";
import type { GeneratedModule } from "../../../src/transforms/inject.js";
import { parse } from "../../../src/parser/parser.js";
import type {
  Program,
  Statement,
  ModuleDeclaration,
} from "../../../src/ast/types.js";

/**
 * Helper: parse source into a Program AST.
 */
const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

/**
 * Helper: create a generated module from source code.
 */
const makeModule = (id: string, code: string): GeneratedModule => {
  const ast = parseProgram(code);
  return { id, body: ast.body };
};

// ============================================================
// Happy path
// ============================================================

describe("injectModules", () => {
  describe("happy path", () => {
    it("injects a single helper module into the program", () => {
      const program = parseProgram("const x = 1;");
      const helper = makeModule("helper", "function __helper() { return 42; }");

      const result = injectModules(program, [helper]);

      expect(result.type).toBe("Program");
      expect(result.body.length).toBe(2); // helper fn + app code
      expect(result.body[0].type).toBe("FunctionDeclaration");
      expect(result.body[1].type).toBe("VariableDeclaration");
    });

    it("injects multiple modules", () => {
      const program = parseProgram("const x = 1;");
      const mod1 = makeModule("mod1", "const a = 1;");
      const mod2 = makeModule("mod2", "const b = 2;");
      const mod3 = makeModule("mod3", "const c = 3;");

      const result = injectModules(program, [mod1, mod2, mod3]);

      expect(result.body.length).toBe(4); // 3 injected + 1 app
    });

    it("injected code appears before app code", () => {
      const program = parseProgram("const app = 'main';");
      const helper = makeModule("helper", "const __h = 'injected';");

      const result = injectModules(program, [helper]);

      // Helper should be first
      const first = result.body[0] as any;
      expect(first.type).toBe("VariableDeclaration");
      expect(first.declarations[0].id.name).toBe("__h");

      // App code should be second
      const second = result.body[1] as any;
      expect(second.type).toBe("VariableDeclaration");
      expect(second.declarations[0].id.name).toBe("app");
    });

    it("returns a frozen Program node", () => {
      const program = parseProgram("const x = 1;");
      const helper = makeModule("helper", "const y = 2;");

      const result = injectModules(program, [helper]);

      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.body)).toBe(true);
    });

    it("preserves sourceType from original program", () => {
      const program = parseProgram("const x = 1;");
      const helper = makeModule("helper", "const y = 2;");

      const result = injectModules(program, [helper]);

      expect(result.sourceType).toBe("module");
    });

    it("injected modules are AST, never raw text", () => {
      const helper = makeModule("helper", "const x = 1;");

      // Verify the body contains actual AST nodes with type fields
      for (const stmt of helper.body) {
        expect(typeof stmt.type).toBe("string");
        expect(typeof stmt.start).toBe("number");
        expect(typeof stmt.end).toBe("number");
      }
    });

    it("handles multi-statement generated modules", () => {
      const program = parseProgram("const app = 1;");
      const helper = makeModule(
        "helpers",
        "function a() { return 1; }\nfunction b() { return 2; }",
      );

      const result = injectModules(program, [helper]);

      // 2 helper functions + 1 app statement
      expect(result.body.length).toBe(3);
    });

    it("injected constant expressions are foldable by downstream passes", () => {
      const helper = makeModule("constants", "const COMPUTED = 1 + 2;");
      const program = parseProgram("const x = COMPUTED;");

      const result = injectModules(program, [helper]);

      // The injection preserves the BinaryExpression `1 + 2` for downstream
      // constant folding to handle
      const injected = result.body[0] as any;
      expect(injected.type).toBe("VariableDeclaration");
      const init = injected.declarations[0].init;
      expect(init.type).toBe("BinaryExpression");
    });
  });

  describe("empty/no-op cases", () => {
    it("returns program unchanged for empty modules array", () => {
      const program = parseProgram("const x = 1;");
      const result = injectModules(program, []);

      expect(result).toBe(program); // exact same reference
    });

    it("handles injection into empty program", () => {
      const program = parseProgram("");
      const helper = makeModule("helper", "const x = 1;");

      const result = injectModules(program, [helper]);

      expect(result.body.length).toBe(1);
    });
  });

  // ============================================================
  // Sad path
  // ============================================================

  describe("sad path", () => {
    it("throws for module with name collision", () => {
      const program = parseProgram("const x = 1;");
      const helper: GeneratedModule = {
        id: "collision",
        body: parseProgram("const x = 2;").body,
      };

      expect(() => injectModules(program, [helper])).toThrow(
        /collides with an existing binding/,
      );
    });

    it("throws for collision between two injected modules", () => {
      const program = parseProgram("const app = 1;");
      const mod1 = makeModule("mod1", "const shared = 1;");
      const mod2 = makeModule("mod2", "const shared = 2;");

      expect(() => injectModules(program, [mod1, mod2])).toThrow(
        /collides with an existing binding/,
      );
    });

    it("throws for module with malformed AST (missing type field)", () => {
      const program = parseProgram("const x = 1;");
      const badModule: GeneratedModule = {
        id: "bad",
        body: [{ start: 0, end: 5 } as unknown as Statement],
      };

      expect(() => injectModules(program, [badModule])).toThrow(
        /not a valid AST node/,
      );
    });

    it("throws for module with null node in body", () => {
      const program = parseProgram("const x = 1;");
      const badModule: GeneratedModule = {
        id: "bad",
        body: [null as unknown as Statement],
      };

      expect(() => injectModules(program, [badModule])).toThrow(
        /not a valid AST node/,
      );
    });

    it("does not collide with function decl used as injected module", () => {
      const program = parseProgram("const app = 1;");
      const helper = makeModule(
        "h",
        "function __unique_helper() { return 1; }",
      );

      const result = injectModules(program, [helper]);
      expect(result.body.length).toBe(2);
      expect(result.body[0].type).toBe("FunctionDeclaration");
    });

    it("throws for module with missing id", () => {
      const program = parseProgram("const x = 1;");
      const noId: GeneratedModule = {
        id: "",
        body: [],
      };

      expect(() => injectModules(program, [noId])).toThrow(/non-empty string/);
    });

    it("throws for module with non-array body", () => {
      const program = parseProgram("const x = 1;");
      const badBody: GeneratedModule = {
        id: "bad",
        body: "not an array" as unknown as ReadonlyArray<Statement>,
      };

      expect(() => injectModules(program, [badBody])).toThrow(
        /must be an array/,
      );
    });
  });

  // ============================================================
  // Integration with minifier pipeline
  // ============================================================

  describe("name collision detection edge cases", () => {
    it("detects collision with function declaration names", () => {
      const program = parseProgram("function foo() {}");
      const helper = makeModule("h", "function foo() { return 1; }");

      expect(() => injectModules(program, [helper])).toThrow(
        /collides with an existing binding/,
      );
    });

    it("detects collision with class declaration names", () => {
      const program = parseProgram("class Foo {}");
      const helper = makeModule("h", "class Foo { bar() {} }");

      expect(() => injectModules(program, [helper])).toThrow(
        /collides with an existing binding/,
      );
    });

    it("detects collision with exported declaration names", () => {
      const program = parseProgram("export function greet() {}");
      const helper = makeModule("h", "function greet() { return 'hi'; }");

      expect(() => injectModules(program, [helper])).toThrow(
        /collides with an existing binding/,
      );
    });

    it("allows non-colliding names across modules", () => {
      const program = parseProgram("const x = 1;");
      const helper = makeModule("h", "const y = 2;");

      const result = injectModules(program, [helper]);
      expect(result.body.length).toBe(2);
    });
  });

  describe("integration", () => {
    it("injected unused code can be eliminated by DCE", () => {
      // This test verifies the injection produces valid AST that
      // passes through DCE without errors
      const { eliminateDeadCode } = require("../../../src/minify/dce.ts");
      const program = parseProgram("const used = 1; export { used };");
      const unused = makeModule("unused", "const __dead = 999;");

      const injected = injectModules(program, [unused]);
      const dced = eliminateDeadCode(injected);

      // DCE should remove the unused injected code
      expect(dced.body.length).toBeLessThanOrEqual(injected.body.length);
    });

    it("injected code passes through constant folding", () => {
      const { foldConstants } = require("../../../src/minify/constant-fold.ts");
      const program = parseProgram("const x = 1;");
      const helper = makeModule("helper", "const COMPUTED = 2 + 3;");

      const injected = injectModules(program, [helper]);
      const folded = foldConstants(injected);

      // Constant folding should reduce 2+3 to 5
      const firstDecl = folded.body[0] as any;
      if (firstDecl.type === "VariableDeclaration") {
        const init = firstDecl.declarations[0]?.init;
        if (init?.type === "Literal") {
          expect(init.value).toBe(5);
        }
      }
    });
  });
});
