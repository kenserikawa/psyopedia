import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REDACTION, createRedactor, type RedactedSegment } from "./redaction";

const SAMPLE = [
  "The Black Eye Club is a conspiracy theory noting that numerous world leaders, celebrities, and public figures have appeared in public with unexplained black left eyes, suggesting a secret initiation ritual or control mechanism.",
  "Public figures photographed with black eyes include Pope Francis, George W. Bush, John McCain, Prince Philip, John Kerry, and numerous entertainment figures — all on the left eye.",
  "**Coincidence** — Skeptics note that black eyes are common injuries and confirmation bias selects for matching cases",
  "Demonstrates how confirmation bias and pattern recognition can construct elaborate narratives from unrelated events.",
];

function redactAll(seed: string, lines: string[]): RedactedSegment[][] {
  const redact = createRedactor(seed);
  return lines.map((line) => redact(line));
}

const bars = (segments: RedactedSegment[][]) => segments.flat().filter((s) => s.delay !== undefined);

test("las tachaduras no quitan ni cambian texto", () => {
  for (const [index, segments] of redactAll("ficha", SAMPLE).entries()) {
    assert.equal(segments.map((s) => s.text).join(""), SAMPLE[index]);
  }
  const redact = createRedactor("bordes");
  for (const line of ["", "   ", "uno", "  dos  espacios  ", "una línea\tcon tabulador"]) {
    assert.equal(redact(line).map((s) => s.text).join(""), line);
  }
});

test("la misma ficha se tacha siempre igual y otra ficha distinto", () => {
  assert.deepEqual(redactAll("mkultra", SAMPLE), redactAll("mkultra", SAMPLE));
  assert.notDeepEqual(redactAll("mkultra", SAMPLE), redactAll("paperclip", SAMPLE));
});

test("una barra tapa palabras enteras, sin espacios en los bordes", () => {
  for (const bar of bars(redactAll("ficha", SAMPLE))) {
    assert.match(bar.text, /^\S(.*\S)?$/);
  }
});

test("se tacha una parte visible del texto, no todo", () => {
  const segments = redactAll("densidad", Array.from({ length: 20 }, () => SAMPLE.join(" ")));
  const all = segments.flat().map((s) => s.text).join("").length;
  const hidden = bars(segments).reduce((sum, s) => sum + s.text.length, 0);
  assert.ok(hidden / all > 0.25 && hidden / all < 0.6, `fracción tachada: ${(hidden / all).toFixed(2)}`);
});

test("las barras se retiran escalonadas y todo queda limpio en 1,5 s como mucho", () => {
  assert.ok(REDACTION.lastStartMs + REDACTION.durationMs <= 1500);

  const delays = bars(redactAll("tiempos", Array.from({ length: 10 }, () => SAMPLE.join(" ")))).map((s) => s.delay!);
  assert.ok(delays.length > 40);
  for (const delay of delays) {
    assert.ok(delay >= REDACTION.firstStartMs && delay <= REDACTION.lastStartMs, `retraso fuera de rango: ${delay}`);
  }
  // No se retiran todas a la vez: las primeras arrancan antes que las siguientes.
  assert.ok(delays[0] < delays[10]);
  assert.ok(new Set(delays.slice(0, 20)).size > 15);
  // Las del final de un texto largo ya no esperan más que la última salida.
  assert.equal(delays.at(-1), REDACTION.lastStartMs);
});

test("la duración de globals.css es la de REDACTION", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  assert.match(css, new RegExp(`animation: redact-lift ${REDACTION.durationMs}ms ease-in both`));
});
