
import React, { useEffect, useState } from 'react';
import { mensajeDeAcceso } from '../src/app/mensajes';

interface LoginProps {
  /** Devuelve por qué no se ha podido entrar, o `null` si se ha entrado. */
  onLogin: (email: string, password: string) => Promise<string | null>;
}

const REMEMBER_EMAIL_KEY = 'remembered_login_email';

const Login: React.FC<LoginProps> = ({ onLogin }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [rememberUser, setRememberUser] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Cargar email recordado al montar
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_EMAIL_KEY);
      if (saved) {
        setEmail(saved);
        setRememberUser(true);
      }
    } catch {
      // Si localStorage está bloqueado (algunos navegadores/modos), no hacemos nada
    }
  }, []);

  const persistEmailIfNeeded = (nextRemember: boolean, nextEmail: string) => {
    try {
      const clean = nextEmail.trim();
      if (nextRemember && clean) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, clean);
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }
    } catch {
      // localStorage no disponible: ignoramos
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      setError("Escribe tu email y tu contraseña para entrar.");
      return;
    }

    // Guardar/borrar email según checkbox (antes o después da igual)
    persistEmailIfNeeded(rememberUser, email);

    setIsLoading(true);
    setError(null);
    try {
      setError(await onLogin(email.trim(), password));
    } catch (e) {
      console.error("Error al entrar:", e);
      setError(mensajeDeAcceso(e as Error));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-dvh bg-white sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex flex-col justify-between gap-6 bg-cielo px-5 pt-6 sm:px-[5vw] sm:pt-[5vw]">
        <div>
          <h1 className="text-[clamp(2.75rem,7vw,5.75rem)] font-black leading-[0.92] tracking-[-0.02em]">
            Grupo Joven
          </h1>
          <p className="mt-3 text-[clamp(1.2rem,2vw,1.55rem)] text-black">Gestión de Asistencia</p>
        </div>
        <img
          src="/marca/dibujo.svg"
          alt=""
          width={430}
          height={215}
          className="mx-auto w-full max-w-[360px] sm:max-w-[660px]"
        />
      </div>

      <div className="flex items-center justify-center px-5 py-8">
        <form onSubmit={handleSubmit} noValidate className="w-full max-w-[400px] space-y-5">
          <div className="space-y-4">
            <div>
              <label htmlFor="acceso-email" className="mb-1 block font-bold text-black">
                Email
              </label>
              <input
                id="acceso-email"
                type="email"
                placeholder="ej: coordinador@parroquia.es"
                value={email}
                onChange={(e) => {
                  const v = e.target.value;
                  setEmail(v);
                  // Si está marcado, mantenemos actualizado lo guardado
                  if (rememberUser) persistEmailIfNeeded(true, v);
                }}
                autoComplete="email"
                className="min-h-12 w-full rounded-xl border-2 border-campo bg-white px-4 py-2 focus:border-black"
              />
            </div>

            <div>
              <label htmlFor="acceso-contrasena" className="mb-1 block font-bold text-black">
                Contraseña
              </label>
              <input
                id="acceso-contrasena"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                aria-describedby="acceso-ayuda"
                className="min-h-12 w-full rounded-xl border-2 border-campo bg-white px-4 py-2 focus:border-black"
              />
              <p id="acceso-ayuda" className="mt-2 text-sm text-suave">
                ¿Has olvidado la contraseña? Pide a tu coordinador que te ponga una nueva.
              </p>
            </div>

            {/* Checkbox "Recordar email" */}
            <label className="flex items-center gap-3 pt-1 select-none">
              <input
                type="checkbox"
                checked={rememberUser}
                onChange={(e) => {
                  const next = e.target.checked;
                  setRememberUser(next);
                  persistEmailIfNeeded(next, email);
                }}
                className="h-[22px] w-[22px] accent-cielo-tinta"
              />
              <span>Recordar email</span>
            </label>
          </div>

          <div className="flex items-center justify-center">
            <img
              src="/marca/logo.svg"
              alt="Logo San Pascual Baylón"
              className="h-36 w-auto"
            />
          </div>

          <div role="alert">
            {error && <p className="rounded-xl bg-baja-tenue p-4 font-bold text-baja">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            aria-label={isLoading ? "Entrando" : undefined}
            className="boton-principal min-h-[54px] w-full text-lg"
          >
            {isLoading ? (
              <div className="w-5 h-5 border-3 border-white/30 border-t-white rounded-full animate-spin"></div>
            ) : (
              "Entrar al Panel"
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;

