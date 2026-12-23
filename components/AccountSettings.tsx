import React, { useState } from "react";
import { mensajeDeFallo } from "../src/app/mensajes";
import { Key } from "lucide-react";
import { supabase } from "../src/lib/supabaseClient";
import { User } from "../types";

interface AccountSettingsProps {
  isOnline: boolean;
}

const AccountSettings: React.FC<AccountSettingsProps> = ({ isOnline }) => {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleUpdatePassword = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se puede actualizar la contraseña hasta que vuelva internet.");
      return;
    }
    if (!newPassword) {
      alert("Por favor introduce una nueva contraseña.");
      return;
    }
    if (newPassword !== confirmPassword) {
      alert("Las contraseñas no coinciden.");
      return;
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      console.error("Error cambiando la contraseña:", error);
      alert(
        error.code === "same_password"
          ? "Esa ya es tu contraseña. Escribe una distinta."
          : error.code === "weak_password"
            ? "Esa contraseña es demasiado fácil de adivinar. Prueba con una más larga."
            : mensajeDeFallo("No se ha podido cambiar la contraseña.", error)
      );
      return;
    }

    setNewPassword("");
    setConfirmPassword("");
    alert("Contraseña actualizada con éxito.");
  };

  return (
    <div className="max-w-xl space-y-8">
      <div className="bg-white p-6 lg:p-8 rounded-3xl">
        <p className="mb-6 text-base text-black">Cambia tu contraseña de acceso.</p>

        <div className="space-y-4">
          <div>
            <label htmlFor="cuenta-nueva-contrasena" className="etiqueta">
              Nueva Contraseña
            </label>
            <input id="cuenta-nueva-contrasena"
              type="password"
              className="campo"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="cuenta-confirmar-contrasena" className="etiqueta">
              Confirmar Contraseña
            </label>
            <input id="cuenta-confirmar-contrasena"
              type="password"
              className="campo"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <button
            onClick={() => void handleUpdatePassword()}
            className="boton-principal mt-4 w-full"
          >
            Actualizar Contraseña
          </button>
        </div>
      </div>
    </div>
  );
};

export default AccountSettings;