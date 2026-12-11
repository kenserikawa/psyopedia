import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { STATIC_ROUTES, switchLocalePath } from "./locale-switch";

const pairs = [{ slug: "operation-paperclip", slugEs: "operacion-paperclip" }];

test("switchLocalePath lleva la ficha al slug del otro idioma", () => {
  assert.equal(switchLocalePath("/es/catalog/operacion-paperclip/", "en", pairs), "/en/catalog/operation-paperclip/");
  assert.equal(switchLocalePath("/en/catalog/operation-paperclip", "es", pairs), "/es/catalog/operacion-paperclip/");
});

test("switchLocalePath conserva las rutas sin slug y cae a la portada si no reconoce la ruta", () => {
  assert.equal(switchLocalePath("/es/catalog/", "en", pairs), "/en/catalog/");
  assert.equal(switchLocalePath("/en/legal/privacy/", "es", pairs), "/es/legal/privacy/");
  assert.equal(switchLocalePath("/en/iceberg/", "es", pairs), "/es/iceberg/");
  assert.equal(switchLocalePath("/es/catalog/no-existe/", "en", pairs), "/en/");
  assert.equal(switchLocalePath("/", "es", pairs), "/es/");
});

test("switchLocalePath da la misma ruta con o sin barra final y ante rutas que no existen", () => {
  // usePathname() puede dar la ruta con o sin barra final según se pinte en el servidor o en el navegador.
  assert.equal(switchLocalePath("/en", "es", pairs), "/es/");
  assert.equal(switchLocalePath("/en/", "es", pairs), "/es/");
  assert.equal(switchLocalePath("/es/legal/terms", "en", pairs), "/en/legal/terms/");
  // Un slug español no vale en la ruta inglesa, ni una ruta más honda que la ficha.
  assert.equal(switchLocalePath("/en/catalog/operacion-paperclip/", "es", pairs), "/es/");
  assert.equal(switchLocalePath("/en/catalog/operation-paperclip/extra/", "es", pairs), "/es/");
  assert.equal(switchLocalePath("/en/legal/", "es", pairs), "/es/");
  assert.equal(switchLocalePath("/fr/catalog/", "es", pairs), "/es/");
});

test("las rutas sin slug de switchLocalePath son las páginas de src/app/[locale]", () => {
  const root = path.join(process.cwd(), "src", "app", "[locale]");
  const pages = fs
    .readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx" && !path.dirname(file).includes("["))
    .map((file) => path.dirname(file).split(path.sep).join("/").replace(/^\.$/, ""));
  assert.deepEqual(pages.sort(), [...STATIC_ROUTES].sort());
});
