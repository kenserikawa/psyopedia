"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { asset } from "@/lib/site";

const focusRing =
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

interface MobileNavProps {
  locale: string;
  /** Ruta actual sin el idioma («catalog», «iceberg»…), para marcar el enlace de la página abierta. */
  section: string;
}

/**
 * Menú de móvil: el botón abre la hoja inferior con los enlaces de 44px o más.
 * La hoja atrapa el foco, cierra con Escape y con el fondo, y devuelve el foco al botón.
 */
export function MobileNav({ locale, section }: MobileNavProps) {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);

  const links = [
    { href: `/${locale}/catalog/`, label: t("catalog"), current: section === "catalog" },
    { href: `/${locale}/iceberg/`, label: t("iceberg"), current: section === "iceberg", icon: true },
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("openMenu")}
        className={`-mr-3 inline-flex size-11 items-center justify-center rounded-[6px] text-ink transition-transform ease-spring motion-safe:active:scale-[0.96] md:hidden ${focusRing}`}
      >
        <Menu aria-hidden="true" className="size-5" />
      </SheetTrigger>
      <SheetContent title={t("menu")}>
        <ul role="list" className="divide-y divide-border">
          {links.map((link) => (
            <li key={link.href}>
              {/* Cerrar al pulsar: la cabecera sigue montada al navegar y la hoja se quedaría abierta. */}
              <Link
                href={link.href}
                aria-current={link.current ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-14 items-center gap-3 rounded-[6px] caps text-[13px] text-ink underline-offset-[6px] aria-[current=page]:underline ${focusRing}`}
              >
                {link.icon && <Image src={asset("/iceberg-emoji.png")} alt="" width={22} height={22} />}
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
