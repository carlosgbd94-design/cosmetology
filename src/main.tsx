import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { initGlobalErrorHandling } from './errorHandler.ts';
import { lazyNamed } from './lazyUtil.tsx';
// Páginas públicas: solo se descargan cuando la URL las pide.
const MobileUploadPage = lazyNamed<any>(() => import('./MobileUploadPage.tsx'), 'MobileUploadPage');
const RoutinePortalPage = lazyNamed<any>(() => import('./PublicPages.tsx'), 'RoutinePortalPage');
const IntakeFormPage = lazyNamed<any>(() => import('./PublicPages.tsx'), 'IntakeFormPage');
const BookingPage = lazyNamed<any>(() => import('./PublicPages.tsx'), 'BookingPage');
const LandingPage = lazyNamed<any>(() => import('./LandingPage.tsx'), 'LandingPage');
const LegalPage = lazyNamed<any>(() => import('./LegalPages.tsx'), 'LegalPage');

// Tras un despliegue nuevo, una pestaña abierta con la versión anterior pide módulos que ya no existen.
// En ese caso se recarga una sola vez para traer la versión nueva (el flag evita bucles).
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  if (sessionStorage.getItem('chunk_reload') !== '1') {
    sessionStorage.setItem('chunk_reload', '1');
    window.location.reload();
  }
});
setTimeout(() => sessionStorage.removeItem('chunk_reload'), 10000);

// Initialize background error monitoring
initGlobalErrorHandling();

// El puente de fotos celular -> PC (ver PhotoBridgeModal en App.tsx) abre esta misma URL con
// ?mobileUpload=<token> desde el QR. Se detecta aquí, antes de montar <App/>, para que el celular
// nunca pase por la pantalla de login/licencia (no tiene el token de licencia guardado y no debería
// consumir uno de los dispositivos permitidos solo para mandar una foto).
const urlParams = new URLSearchParams(window.location.search);
const mobileUploadToken = urlParams.get('mobileUpload');
const mobileUploadSlot = urlParams.get('slot') || '';
const mobileUploadSide = urlParams.get('side') || '';
// Enlaces públicos para clientas (también sin login/licencia): rutina, historia clínica y reservas.
const routineToken = urlParams.get('routine');
const intakeToken = urlParams.get('intake');
const bookToken = urlParams.get('book');
const showLanding = urlParams.has('landing');
const legalPage = urlParams.get('legal');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {mobileUploadToken ? (
        <MobileUploadPage token={mobileUploadToken} slotLabel={mobileUploadSlot} sideLabel={mobileUploadSide} />
      ) : routineToken ? (
        <RoutinePortalPage token={routineToken} />
      ) : intakeToken ? (
        <IntakeFormPage token={intakeToken} />
      ) : bookToken ? (
        <BookingPage token={bookToken} />
      ) : legalPage ? (
        <LegalPage page={legalPage} />
      ) : showLanding ? (
        <LandingPage />
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
