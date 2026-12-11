/*
 * Tachaduras de la ficha: el cuerpo se abre como un informe censurado y las
 * barras se retiran una tras otra, en orden de lectura (globals.css, .redact).
 * Se deciden en el build con una semilla por ficha: el HTML estático sale igual
 * en cada export y el texto sigue entero en el DOM para lectores de pantalla y
 * buscadores. Sin animación (movimiento reducido) no se pinta ninguna barra.
 */

export const REDACTION = {
  /** La primera barra espera un instante, lo justo para ver el informe tachado. */
  firstStartMs: 150,
  /** Separación media entre una barra y la siguiente. */
  stepMs: 35,
  /** Desorden de cada salida, para que las barras no avancen en fila. */
  jitterMs: 70,
  /** Ninguna barra arranca más tarde: las de más abajo salen todas aquí. */
  lastStartMs: 1100,
  /** Lo que tarda una barra en retirarse (globals.css: animation: redact-lift). */
  durationMs: 400,
  /** Probabilidad de que una palabra abra una barra. */
  startChance: 0.25,
  /** Palabras que tapa una barra como mucho. */
  maxWords: 4,
} as const;

export interface RedactedSegment {
  text: string;
  /** Solo en las barras: cuándo empiezan a retirarse, en ms desde que se pinta la página. */
  delay?: number;
}

/** FNV-1a: convierte la semilla de la ficha en un entero de 32 bits. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: aleatorio con semilla, repetible entre builds. */
function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Devuelve una función que parte cada línea del cuerpo en texto limpio y
 * barras. Una misma función para toda la ficha: los retrasos siguen contando
 * de una línea a la siguiente, así que las barras se retiran de arriba abajo.
 */
export function createRedactor(seed: string): (line: string) => RedactedSegment[] {
  const random = seededRandom(hash(seed));
  let bars = 0;

  const nextDelay = () => {
    const delay = REDACTION.firstStartMs + bars * REDACTION.stepMs + Math.round(random() * REDACTION.jitterMs);
    bars++;
    return Math.min(delay, REDACTION.lastStartMs);
  };

  return (line) => {
    // Con el grupo de captura, las palabras quedan en los índices pares y los espacios en los impares.
    const tokens = line.split(/(\s+)/);
    const segments: RedactedSegment[] = [];
    let plain = "";
    let i = 0;

    while (i < tokens.length) {
      const isWord = i % 2 === 0 && tokens[i] !== "";
      if (isWord && random() < REDACTION.startChance) {
        const words = 1 + Math.floor(random() * REDACTION.maxWords);
        // La barra acaba en una palabra: nunca tapa el espacio de después.
        let last = i;
        for (let w = 1; w < words && last + 2 < tokens.length && tokens[last + 2] !== ""; w++) last += 2;
        if (plain) segments.push({ text: plain });
        plain = "";
        segments.push({ text: tokens.slice(i, last + 1).join(""), delay: nextDelay() });
        i = last + 1;
      } else {
        plain += tokens[i];
        i++;
      }
    }

    if (plain || segments.length === 0) segments.push({ text: plain });
    return segments;
  };
}
