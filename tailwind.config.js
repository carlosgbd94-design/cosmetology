import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Urbanist', 'sans-serif'],
        sora: ['Sora', 'sans-serif'],
        outfit: ['Sora', 'Urbanist', 'sans-serif'],
      },
      transitionProperty: {
        'all-custom': 'all',
      },
      transitionTimingFunction: {
        'custom-bezier': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      transitionDuration: {
        '400': '400ms',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(-4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        toastIn: {
          '0%': { opacity: '0', transform: 'translateX(16px) scale(0.97)' },
          '100%': { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 0.18s ease-out both',
        'toast-in': 'toastIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
      colors: {
        // Porcelana / tinta cálida: neutros con subtono rosado-beige en lugar del gris azulado por defecto.
        slate: { 50: '#FAF7F4', 100: '#F3EEE9', 200: '#E7E0D9', 300: '#D3CAC2', 400: '#A59A91', 500: '#7B706A', 600: '#5B514C', 700: '#403735', 800: '#2B2524', 900: '#1B1617', 950: '#100D0E' },
        // Oro rosado / cobre champagne (de la marca): sustituye al ámbar naranja genérico.
        amber: { 50: '#FCF6F1', 100: '#F6E7DC', 200: '#ECCFBC', 300: '#E0B198', 400: '#D09274', 500: '#BC7858', 600: '#A0603F', 700: '#7F4A31', 800: '#603728', 900: '#452619' },
        luxe: {
          50: '#F8F4EF', 100: '#F1EBE4', 200: '#E3DAD0', 300: '#CFC4BA', 400: '#A1958B', 500: '#7A6F68', 600: '#4D4441',
          700: '#2A2425', 800: '#1D1819', 900: '#141011', 950: '#0C0A0B',
        },
        bronze: { 50: '#FCF6F1', 100: '#F6E7DC', 500: '#C48B6A', 600: '#A86B4E', 700: '#85503A' }
      }
    },
  },
  plugins: [
    // Variante "touch:" análoga a "dark:" (mismo mecanismo que darkMode: 'class'): en vez de basarse
    // en el ancho de pantalla (que ya cubren sm:/md:/lg:), se activa cuando App.tsx pone la clase
    // "touch-device" en el contenedor raíz según isTouchPrimaryDevice(). Así cualquier elemento puede
    // llevar ajustes específicos para dedo/lápiz (touch:grid-cols-1, touch:py-3, etc.) sin repetir
    // ternarios de JS en cada sitio.
    plugin(function ({ addVariant }) {
      addVariant('touch', '.touch-device &');
    }),
  ],
}
