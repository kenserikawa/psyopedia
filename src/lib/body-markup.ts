/*
 * Marcas en línea del cuerpo de una ficha. Hoy solo la negrita «**texto**», la única que
 * usa content/ (sobre todo en «- **Título** — explicación»). Como en CommonMark, el texto
 * en negrita no empieza ni acaba en espacio; un «**» sin pareja se queda como texto.
 *
 * La negrita se quita antes de tachar (src/lib/redaction.ts) y se vuelve a aplicar
 * después, cortando cada barra por sus bordes: así una barra puede tapar media negrita
 * sin que los asteriscos lleguen nunca a la página.
 */
import type { RedactedSegment } from "./redaction";

export interface Run {
  text: string;
  bold: boolean;
}

export interface RedactedRuns {
  /** Solo en las barras: cuándo empiezan a retirarse, como en RedactedSegment. */
  delay?: number;
  runs: Run[];
}

const BOLD = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g;

/** Parte una línea en tramos normales y en negrita, sin los asteriscos. */
export function parseBold(line: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const match of line.matchAll(BOLD)) {
    if (match.index > last) runs.push({ text: line.slice(last, match.index), bold: false });
    runs.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < line.length) runs.push({ text: line.slice(last), bold: false });
  return runs;
}

/** Reparte los tramos de `runs` entre los segmentos del tachado, que cubren el mismo texto. */
export function applyRuns(segments: RedactedSegment[], runs: Run[]): RedactedRuns[] {
  let index = 0;
  let offset = 0;
  return segments.map((segment) => {
    const pieces: Run[] = [];
    let remaining = segment.text.length;
    while (remaining > 0) {
      const run = runs[index];
      if (!run) throw new Error(`El tachado no cubre el mismo texto que la negrita: «${segment.text}»`);
      const take = Math.min(remaining, run.text.length - offset);
      pieces.push({ text: run.text.slice(offset, offset + take), bold: run.bold });
      remaining -= take;
      offset += take;
      if (offset === run.text.length) {
        index++;
        offset = 0;
      }
    }
    return segment.delay === undefined ? { runs: pieces } : { delay: segment.delay, runs: pieces };
  });
}

/** Una línea del cuerpo lista para pintar: tachada con `redact` y con su negrita. */
export function redactLine(redact: (line: string) => RedactedSegment[], line: string): RedactedRuns[] {
  const runs = parseBold(line);
  return applyRuns(redact(runs.map((run) => run.text).join("")), runs);
}
