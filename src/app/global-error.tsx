"use client";

// Captura los errores de los layouts, también del de [locale] (el que pinta <html>), que su
// error.tsx no cubre. Queda fuera de NextIntlClientProvider, así que el texto va en los dos
// idiomas, como en la 404. Sustituye al documento entero y no importa globals.css (otra copia
// de la hoja podría reordenarse con las del iceberg): lleva su propia hoja mínima con los
// valores del tema (tinta, hielo, texto secundario y acento del foco).
const styles = `
.global-error{box-sizing:border-box;display:flex;min-height:100dvh;max-width:720px;margin:0 auto;padding:64px 16px;flex-direction:column;align-items:center;justify-content:center;text-align:center}
@media (min-width:768px){.global-error{padding-inline:24px}}
.global-error h1{margin:0;font-size:40px;line-height:1.1;font-weight:500;letter-spacing:-0.02em;text-wrap:balance}
@media (min-width:768px){.global-error h1{font-size:48px}}
.global-error p{margin:16px 0 0;font-size:20px;line-height:1.6;color:#4a5b70}
.global-error button{display:inline-flex;min-height:44px;margin-top:32px;padding:0 20px;align-items:center;justify-content:center;gap:8px;border:0;border-radius:6px;background:#0a1628;color:#e4f4ff;font:inherit;font-size:16px;font-weight:500;cursor:pointer;transition:transform 150ms cubic-bezier(0.22,1,0.36,1)}
.global-error button:focus-visible{outline:none;box-shadow:0 0 0 2px #ffffff,0 0 0 4px #1f6f9c}
@media (prefers-reduced-motion:no-preference){.global-error button:active{transform:scale(0.96)}}
`;

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#ffffff", color: "#0a1628", fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace', textTransform: "uppercase", letterSpacing: "0.04em" }}>
        {/* React lleva el <title> al <head>; global-error no admite metadata. */}
        <title>Something went wrong · Algo ha salido mal | Psyopedia</title>
        <style>{styles}</style>
        <main className="global-error">
          <h1>Something went wrong</h1>
          <p lang="es">Algo ha salido mal</p>
          <button type="button" onClick={reset}>
            Try again
            <span aria-hidden="true">·</span>
            <span lang="es">Reintentar</span>
          </button>
        </main>
      </body>
    </html>
  );
}
