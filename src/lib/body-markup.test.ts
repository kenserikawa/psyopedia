import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { applyRuns, parseBold, redactLine, type Run } from "./body-markup";
import { createRedactor } from "./redaction";

const text = (runs: Run[]) => runs.map((r) => r.text).join("");

test("parseBold separa la negrita «**…**» del texto normal", () => {
  assert.deepEqual(parseBold("- **Murales** — escenas apocalípticas"), [
    { text: "- ", bold: false },
    { text: "Murales", bold: true },
    { text: " — escenas apocalípticas", bold: false },
  ]);
  assert.deepEqual(parseBold("**No credible evidence.** The moon landing theory is debunked."), [
    { text: "No credible evidence.", bold: true },
    { text: " The moon landing theory is debunked.", bold: false },
  ]);
  assert.deepEqual(parseBold("**uno** y **dos**"), [
    { text: "uno", bold: true },
    { text: " y ", bold: false },
    { text: "dos", bold: true },
  ]);
  assert.deepEqual(parseBold("sin marcas"), [{ text: "sin marcas", bold: false }]);
  assert.deepEqual(parseBold(""), []);
});

test("parseBold deja como texto los asteriscos sin pareja o pegados a espacios", () => {
  for (const line of ["a ** b", "**abierto sin cierre", "** con espacios **", "****"]) {
    assert.deepEqual(parseBold(line), [{ text: line, bold: false }], line);
  }
});

test("applyRuns corta las barras del tachado por los bordes de la negrita", () => {
  const runs = parseBold("**No credible evidence.** The moon");
  const segments = [{ text: "No " }, { text: "credible evidence. The", delay: 200 }, { text: " moon" }];
  assert.deepEqual(applyRuns(segments, runs), [
    { runs: [{ text: "No ", bold: true }] },
    {
      delay: 200,
      runs: [
        { text: "credible evidence.", bold: true },
        { text: " The", bold: false },
      ],
    },
    { runs: [{ text: " moon", bold: false }] },
  ]);
  // Una línea vacía da un segmento vacío y ningún tramo.
  assert.deepEqual(applyRuns([{ text: "" }], []), [{ runs: [] }]);
});

test("applyRuns rechaza segmentos que no cubren el mismo texto", () => {
  assert.throws(() => applyRuns([{ text: "más texto" }], [{ text: "más", bold: false }]));
});

test("ningún cuerpo de content/ pinta asteriscos de negrita", () => {
  const dir = path.join(process.cwd(), "content", "operations");
  let boldLines = 0;
  for (const slug of fs.readdirSync(dir)) {
    for (const file of ["body.en.md", "body.es.md"]) {
      const redact = createRedactor(slug);
      for (const line of fs.readFileSync(path.join(dir, slug, file), "utf8").split("\n")) {
        const rendered = redactLine(redact, line);
        const runs = rendered.flatMap((segment) => segment.runs);
        assert.ok(!text(runs).includes("**"), `${slug}/${file}: ${line}`);
        assert.equal(text(runs), line.replace(/\*\*/g, ""), `${slug}/${file}: se ha perdido texto`);
        if (runs.some((r) => r.bold)) boldLines++;
      }
    }
  }
  // Hoy 69 líneas usan negrita: si el parser dejara de verlas, el test lo diría.
  assert.ok(boldLines >= 69, `líneas con negrita: ${boldLines}`);
});
