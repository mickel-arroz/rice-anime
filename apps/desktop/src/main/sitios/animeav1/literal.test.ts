import { expect, test } from "vitest";
import { PageChangedError } from "../adapter.ts";
import { readLiteral } from "./literal.ts";

test("lee los datos como los escribe la página", () => {
  const text = String.raw`{id:159,"ja-jp":"葬送",$a_1:[1,-2.5,.5,1e3],title:"Un \"título\"\n\u003Cb>",a:null,b:true,c:false,d:void 0,e:[],f:{}}`;

  expect(readLiteral(text)).toEqual({
    id: 159,
    "ja-jp": "葬送",
    $a_1: [1, -2.5, 0.5, 1000],
    title: 'Un "título"\n<b>',
    ...{ a: null, b: true, c: false, d: undefined, e: [], f: {} },
  });
});

test("lee solo el primer valor, y admite espacios y saltos de línea entre sus partes", () => {
  expect(readLiteral(' {\n\tnode_ids: [0, 2],\n\tform: null\n});\n alert("]")')).toEqual({
    node_ids: [0, 2],
    form: null,
  });
});

test("un nombre como __proto__ es un dato más", () => {
  const value = readLiteral('{__proto__:{admin:true},"constructor":1}');

  expect(Object.keys(value as object)).toEqual(["__proto__", "constructor"]);
  expect((value as { admin?: boolean }).admin).toBeUndefined();
});

test.each([
  "",
  "{",
  "[1,",
  "[1 2]",
  "[1,]",
  "[,1]",
  "{a:1,}",
  "{a}",
  "{a:b}",
  "{a:alert(1)}",
  "{[a]:1}",
  "{...a}",
  "{get a(){}}",
  "(function(a){return {}}({}))",
  "new Date(0)",
  "`a`",
  "'a'",
  '"a',
  '"a\nb"',
  String.raw`"\x41"`,
  "01",
  "1a",
  "void 1",
  "nullo",
  "/a/",
])("no admite %j", (text) => {
  expect(() => readLiteral(text)).toThrow(PageChangedError);
});

test("unos datos anidados sin fin no son una página que se entienda", () => {
  expect(() => readLiteral("[".repeat(500_000))).toThrow(PageChangedError);
});
