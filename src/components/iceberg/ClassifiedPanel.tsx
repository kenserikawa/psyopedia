'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { ICEBERG_LEVELS } from './constants'
import { useIcebergStore } from './useIcebergStore'
import type { IcebergOperation } from './types'

// Tiempo que se mantiene la ficha anterior al salir de un punto: evita que el
// panel parpadee al pasar el ratón entre dos puntos contiguos.
const HOLD_MS = 260

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 text-[11px] leading-snug">
      <span className="w-24 shrink-0 tracking-[0.12em] text-white/40">
        {label}
      </span>
      <span className="text-white/75">{value}</span>
    </div>
  )
}

export default function ClassifiedPanel({ operations }: { operations: IcebergOperation[] }) {
  const t = useTranslations('iceberg')
  const tEnum = useTranslations('enums')
  const tCommon = useTranslations('common')
  const locale = useLocale()
  const hoveredId = useIcebergStore((s) => s.hoveredOperationId)
  // En táctil no hay hover: la ficha la sostiene la selección explícita.
  const selectedId = useIcebergStore((s) => s.selectedOperationId)
  const [display, setDisplay] = useState<IcebergOperation | null>(null)
  const [visible, setVisible] = useState(false)
  // Móvil: la hoja va arriba si el dot está en la mitad de abajo, para no taparlo.
  const [atTop, setAtTop] = useState(false)
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const activeId = hoveredId ?? selectedId
    const op = operations.find((o) => o.id === activeId) ?? null
    if (holdRef.current) clearTimeout(holdRef.current)

    if (op) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- transición de entrada/salida del panel
      setDisplay(op)
      setVisible(true)
      const dot = document.querySelector(`[data-hs="${CSS.escape(op.id)}"]`)
      if (dot) {
        const r = dot.getBoundingClientRect()
        setAtTop(r.top + r.height / 2 > window.innerHeight / 2)
      }
    } else {
      setVisible(false)
      holdRef.current = setTimeout(() => setDisplay(null), HOLD_MS)
    }

    return () => {
      if (holdRef.current) clearTimeout(holdRef.current)
    }
  }, [hoveredId, selectedId, operations])

  if (!display) return null

  const types = (display.types ?? []).slice(0, 2).map((type) => tEnum(`type.${type}`))
  const actors = (display.actors ?? []).slice(0, 3)

  return (
    <div
      // Escritorio: abajo a la izquierda (los dots ocupan la derecha y el raíl el
      // borde). Móvil: hoja hasta el raíl, arriba (en el sitio del texto de la
      // estación, que ya se apaga) o abajo, en la mitad que no tiene el dot; con
      // el pie y su enlace siempre visibles (el tope de altura recorta el cuerpo).
      // --fold (descent.module.css) la sube por encima de la barra del navegador.
      className={`absolute left-3 right-14 z-20 pointer-events-none transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none md:top-auto md:bottom-[calc(6rem+var(--fold,0px))] md:left-12 md:right-auto md:w-80 ${atTop ? 'top-[10svh]' : 'bottom-[calc(0.75rem+var(--fold,0px))]'}`}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : `translateY(${atTop ? -10 : 10}px)`,
      }}
    >
      {/* Sin hover (táctil) la hoja recibe los toques: si los dejara pasar, tocarla
          para leer la cerraría o seleccionaría el dot que tapa. */}
      <div
        data-dossier
        className={`flex max-h-[40svh] flex-col border border-white/20 bg-black/55 backdrop-blur-sm text-white md:max-h-[calc(100svh-8rem)] ${visible ? '[@media(hover:none)]:pointer-events-auto' : ''}`}
      >
        {/* Cabecera del expediente */}
        <div className="flex items-baseline justify-between border-b border-white/15 px-4 py-2">
          <p className="text-[11px] tracking-[0.24em] text-white/55">
            {t('dossier.header')}
          </p>
          <div className="flex items-baseline gap-3">
            <p className="text-[11px] tracking-[0.16em] text-white/55">
              {t('dossier.level')} {display.icebergLevel}/{ICEBERG_LEVELS.length}
            </p>
            {/* Táctil: tocar fuera también cierra, pero no se adivina. 44px de
                toque con márgenes negativos para no engordar la cabecera. */}
            <button
              type="button"
              onClick={() => useIcebergStore.getState().setSelectedOperation(null)}
              aria-label={tCommon('close')}
              className="-my-3 -mr-3 hidden h-11 w-11 items-center justify-center self-center text-white/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-200 [@media(hover:none)]:flex"
            >
              <span aria-hidden className="text-[15px] leading-none">✕</span>
            </button>
          </div>
        </div>

        {/* Profundidad: los cinco niveles, con el actual encendido */}
        <div className="flex gap-1 px-4 pt-3">
          {ICEBERG_LEVELS.map((level) => (
            <span
              key={level.level}
              className="h-[2px] flex-1 transition-colors duration-300 motion-reduce:transition-none"
              style={{
                backgroundColor:
                  level.level <= display.icebergLevel
                    ? 'rgba(255,255,255,0.75)'
                    : 'rgba(255,255,255,0.15)',
              }}
            />
          ))}
        </div>

        <div className="min-h-0 overflow-hidden px-4 py-3">
          <h3 className="text-[15px] font-medium leading-snug">{display.title}</h3>
          <p className="mt-1.5 text-[11px] tracking-[0.1em] text-white/55">
            {tEnum(`era.${display.era}`)} · {tEnum(`status.${display.status}`)}
          </p>
          <p className="mt-0.5 text-[11px] tracking-[0.1em] text-white/40">
            {t(`levels.${display.icebergLevel}`)}
          </p>

          <p className="mt-3 text-[12px] leading-relaxed text-white/75">
            {display.excerpt.length > 190
              ? display.excerpt.slice(0, 190) + '…'
              : display.excerpt}
          </p>

          {(types.length > 0 || actors.length > 0 || display.outcome) && (
            <div className="mt-3 hidden space-y-1.5 border-t border-white/10 pt-3 md:block">
              {types.length > 0 && <MetaRow label={t('dossier.type')} value={types.join(' · ')} />}
              {actors.length > 0 && <MetaRow label={t('dossier.actors')} value={actors.join(' · ')} />}
              {display.outcome && (
                <MetaRow label={t('dossier.outcome')} value={tEnum(`outcome.${display.outcome}`)} />
              )}
            </div>
          )}
        </div>

        {/* Pie: respaldo documental y la única acción que sí navega */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/15 px-4 py-1 md:py-2">
          <span className="text-[11px] tracking-[0.12em] text-white/55">
            {t('dossier.sources', { count: display.sourceCount ?? 0 })}
          </span>
          {/* Enlace de verdad, no una pista escrita: es la única forma de abrir
              la operación sin hover, y en escritorio da un objetivo grande.
              El contenedor es pointer-events-none; esto lo reactiva. */}
          <Link
            href={`/${locale}/catalog/${display.slug}`}
            className="pointer-events-auto inline-flex min-h-11 items-center whitespace-nowrap text-[11px] tracking-[0.12em] text-sky-200/90 underline-offset-4 hover:text-sky-100 hover:underline focus-visible:text-sky-100 focus-visible:underline md:min-h-0"
          >
            {t('dossier.open')} →
          </Link>
        </div>
      </div>
    </div>
  )
}
