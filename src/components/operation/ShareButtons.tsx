"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import { Check, Link2, Share2 } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

interface ShareButtonsProps {
  url: string;
  title: string;
}

interface IconProps {
  className?: string;
}

function XIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z" />
    </svg>
  );
}

function FacebookIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function RedditIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z" />
    </svg>
  );
}

function WhatsAppIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

// Fila de la hoja: 44px de alto como mínimo, a todo el ancho y con el anillo de foco del sitio.
const optionClass =
  "flex min-h-11 w-full items-center gap-3 py-2 text-left caps text-[13px] text-ink transition-colors hover:text-glint-deep focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

/**
 * Una sola acción «Compartir». Con navigator.share comparte el sistema; si no
 * existe, abre una hoja con X, Facebook, Reddit, WhatsApp y «Copiar enlace».
 */
export function ShareButtons({ url, title }: ShareButtonsProps) {
  const t = useTranslations("operation");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const resetCopied = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetCopied.current), []);

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const networks: { name: string; href: string; Icon: ComponentType<IconProps> }[] = [
    { name: "X", href: `https://x.com/intent/post?url=${encodedUrl}&text=${encodedTitle}`, Icon: XIcon },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`, Icon: FacebookIcon },
    { name: "Reddit", href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`, Icon: RedditIcon },
    { name: "WhatsApp", href: `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`, Icon: WhatsAppIcon },
  ];

  // Cerrar por cualquier vía (X, fondo, Escape o una red) deja «Copiar enlace» listo para la próxima vez.
  const closeSheet = () => {
    setOpen(false);
    clearTimeout(resetCopied.current);
    setCopied(false);
  };

  const handleOpenChange = (next: boolean, details: { cancel: () => void }) => {
    // Se comprueba al pulsar, no al renderizar, para que el HTML del servidor y el del cliente coincidan.
    if (next && "share" in navigator) {
      details.cancel();
      navigator.share({ title, url }).catch((error: unknown) => {
        // Cancelar el diálogo del sistema, o pulsar otra vez con él abierto, no es un fallo; cualquier otro error abre la hoja.
        const name = error instanceof DOMException ? error.name : "";
        if (name !== "AbortError" && name !== "InvalidStateError") setOpen(true);
      });
      return;
    }
    if (next) setOpen(true);
    else closeSheet();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Sin portapapeles (contexto no seguro): no hay nada que confirmar.
      return;
    }
    setCopied(true);
    clearTimeout(resetCopied.current);
    resetCopied.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border px-4 caps text-ink transition-transform ease-spring hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 motion-safe:active:scale-[0.96]">
        <Share2 aria-hidden="true" className="size-4" />
        {t("share")}
      </SheetTrigger>
      <SheetContent title={t("share")}>
        <ul role="list" className="-my-2 divide-y divide-border">
          {networks.map(({ name, href, Icon }) => (
            <li key={name}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("shareVia", { network: name })}
                onClick={closeSheet}
                className={optionClass}
              >
                <Icon className="size-5 shrink-0" />
                {name}
              </a>
            </li>
          ))}
          <li>
            <button type="button" onClick={copyLink} className={optionClass}>
              {copied ? (
                <Check aria-hidden="true" className="size-5 shrink-0" />
              ) : (
                <Link2 aria-hidden="true" className="size-5 shrink-0" />
              )}
              {copied ? t("linkCopied") : t("copyLink")}
            </button>
          </li>
        </ul>
        {/* El botón cambia de texto a la vista; esta región lo anuncia una sola vez al lector de pantalla. */}
        <span aria-live="polite" className="sr-only">
          {copied ? t("linkCopied") : ""}
        </span>
      </SheetContent>
    </Sheet>
  );
}
