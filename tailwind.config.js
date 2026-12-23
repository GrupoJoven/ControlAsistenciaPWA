import animate from "tailwindcss-animate";

/**
 * La paleta del Grupo Joven.
 *
 * El color de la app es `cielo`; el resto de colores significan siempre lo
 * mismo: `olivo` es "ha venido", `llama` es "tarde" o "atención" y `baja` es
 * "asistencia baja" o "borrar".
 *
 * Las familias de Tailwind que ya usaban las pantallas (indigo, violet, slate,
 * amber...) se reasignan aquí a esta paleta, separando fondo, texto y borde: un
 * botón `bg-indigo-600` es negro, y un texto `text-indigo-600`, azul oscuro.
 */
const cielo = {
  DEFAULT: "#bbdcf3",
  suelo: "#ebf5fb",
  tenue: "#dbedf9",
  tinta: "#1d5c88",
};
const olivo = { DEFAULT: "#47702b", tenue: "#e2edd8", tinta: "#3a5d22" };
const llama = { DEFAULT: "#f5bd2b", tenue: "#fff3cf", tinta: "#6b4a00" };
const baja = { DEFAULT: "#b3261e", tenue: "#fbe9e7", oscuro: "#8f1812" };

const fondoPrincipal = {
  50: cielo.tenue,
  100: cielo.tenue,
  500: cielo.DEFAULT,
  600: "#000000",
  700: "#000000",
  800: "#262626",
};
const textoPrincipal = {
  500: cielo.tinta,
  600: cielo.tinta,
  700: cielo.tinta,
  800: "#000000",
  900: "#000000",
};
const bordePrincipal = {
  100: cielo.DEFAULT,
  200: cielo.DEFAULT,
  300: cielo.tinta,
  500: cielo.tinta,
  600: cielo.tinta,
};

const igual = (valor, tonos) => Object.fromEntries(tonos.map((t) => [t, valor]));
const OSCUROS = [500, 600, 700, 800, 900];

const fondoOlivo = { 50: olivo.tenue, 100: olivo.tenue, ...igual(olivo.DEFAULT, OSCUROS) };
const textoOlivo = igual(olivo.tinta, OSCUROS);

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./App.tsx",
    "./index.tsx",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cielo,
        olivo,
        llama,
        baja,
        // Solo para las bandejas, en los servicios de misa.
        marron: "#b45309",
        linea: "#d9d9d6",
        campo: "#8c8c8c",
        punto: "#a9a9a9",
        suave: "#5c5c5c",
      },
      fontFamily: {
        sans: ['"Alegreya Sans"', '"Gill Sans"', '"Trebuchet MS"', "sans-serif"],
      },
      // Alegreya Sans es de ojo pequeño: cada escalón sube un poco.
      fontSize: {
        xs: ["0.9375rem", "1.3"],
        sm: ["1rem", "1.4"],
        base: ["1.0625rem", "1.45"],
        lg: ["1.1875rem", "1.25"],
        xl: ["1.4375rem", "1.15"],
        "2xl": ["1.6875rem", "1.12"],
        "3xl": ["2.125rem", "1.08"],
      },
      borderRadius: { lg: "10px", xl: "12px", "2xl": "14px", "3xl": "18px" },
      boxShadow: {
        sm: "none",
        DEFAULT: "none",
        md: "none",
        lg: "none",
        xl: "0 18px 50px rgb(0 0 0 / .16)",
        "2xl": "0 18px 50px rgb(0 0 0 / .16)",
      },
      backgroundColor: {
        indigo: fondoPrincipal,
        violet: fondoPrincipal,
        blue: fondoPrincipal,
        slate: { 50: "#f3f9fd", 100: "#e9f3fa", 200: "#dcdcda", 900: "#000000" },
        emerald: fondoOlivo,
        green: fondoOlivo,
        amber: { 50: llama.tenue, 100: llama.tenue, 200: "#ffe59b", 500: llama.DEFAULT },
        red: { 50: baja.tenue, 100: baja.tenue, 500: baja.DEFAULT, 600: baja.DEFAULT, 700: baja.oscuro },
        rose: { 50: baja.tenue },
      },
      textColor: {
        indigo: textoPrincipal,
        violet: textoPrincipal,
        blue: textoPrincipal,
        slate: {
          200: "#8c8c8c",
          300: "#767676",
          400: "#666666",
          500: "#5c5c5c",
          600: "#444444",
          700: "#262626",
          800: "#000000",
          900: "#000000",
        },
        emerald: textoOlivo,
        green: textoOlivo,
        amber: igual(llama.tinta, OSCUROS),
        red: igual(baja.DEFAULT, OSCUROS),
        rose: igual(baja.DEFAULT, OSCUROS),
      },
      borderColor: {
        indigo: bordePrincipal,
        violet: bordePrincipal,
        blue: bordePrincipal,
        slate: { 50: "#d9d9d6", 100: "#d9d9d6", 200: "#d9d9d6", 300: "#8c8c8c" },
        emerald: { 100: "#c3d7b2", 200: "#c3d7b2", 600: olivo.DEFAULT },
        green: { 200: "#c3d7b2" },
        amber: { 200: "#f3d88a", 300: llama.DEFAULT, 400: llama.DEFAULT },
        red: { 100: "#eebfbb", 200: "#eebfbb" },
        rose: { 200: "#eebfbb" },
      },
      ringColor: {
        indigo: { 300: "#000000", 500: "#000000" },
        violet: { 500: "#000000" },
      },
      accentColor: {
        indigo: { 600: cielo.tinta },
        violet: { 600: cielo.tinta },
      },
    },
  },
  plugins: [animate],
};
