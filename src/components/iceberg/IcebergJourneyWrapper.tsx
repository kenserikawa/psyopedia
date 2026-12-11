"use client";

import dynamic from "next/dynamic";
import type { IcebergOperation } from "./types";

// Solo cliente: el descenso mide el viewport y cachea el vídeo en memoria. El
// hueco reserva la altura real (1200vh, más la cola de 30vh del perfil en
// vertical) para que el panel del archivo, que viene del servidor justo debajo,
// no salte al hidratar.
const DescentJourney = dynamic(() => import("./descent/DescentJourney"), {
  ssr: false,
  loading: () => <div className="h-[1200vh] portrait:h-[1230vh]" style={{ background: "#b6d5e8" }} />,
});

interface Props {
  operations: IcebergOperation[];
  locale: string;
}

export default function IcebergJourneyWrapper({ operations, locale }: Props) {
  return <DescentJourney operations={operations} locale={locale} />;
}
