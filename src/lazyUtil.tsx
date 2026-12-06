import React, { lazy, Suspense, ComponentType } from 'react';

/** Carga el componente bajo demanda sin tocar los puntos de uso: devuelve un componente con Suspense propio. */
export function lazyNamed<P extends object>(loader: () => Promise<Record<string, any>>, name: string, fallback: React.ReactNode = null) {
  const L = lazy(() => loader().then(m => ({ default: m[name] as ComponentType<P> })));
  const W = (props: P) => <Suspense fallback={fallback}><L {...(props as any)} /></Suspense>;
  return W;
}
