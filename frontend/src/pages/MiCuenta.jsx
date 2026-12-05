import { useState } from 'react';
import { Aviso, Campo } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/services';
import { mensajeError } from '../services/api';

// Cambiar la contraseña propia: sirve al personal y a los clientes (por ejemplo, la inicial que dio el laboratorio).
export default function MiCuenta() {
  const { usuario } = useAuth();
  const [form, setForm] = useState({ actual: '', nueva: '', repetir: '' });
  const [error, setError] = useState('');
  const [listo, setListo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const set = (c) => (e) => setForm((f) => ({ ...f, [c]: e.target.value }));

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setListo(false);
    if (form.nueva !== form.repetir) {
      setError('La contraseña nueva y su repetición no coinciden.');
      return;
    }
    setEnviando(true);
    try {
      await authService.cambiarPassword(form.actual, form.nueva);
      setForm({ actual: '', nueva: '', repetir: '' });
      setListo(true);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="cabecera-pagina"><h1>Mi cuenta</h1></div>
      <p className="suave intro-pagina">{usuario?.nombre} · {usuario?.email}</p>
      <form className="tarjeta-formulario" onSubmit={enviar}>
        <h2>Cambiar mi contraseña</h2>
        <Aviso>{error}</Aviso>
        {listo && <Aviso tipo="exito">Listo: tu contraseña quedó cambiada. Úsala la próxima vez que inicies sesión.</Aviso>}
        <Campo etiqueta="Contraseña actual">
          <input type="password" autoComplete="current-password" value={form.actual} onChange={set('actual')} required />
        </Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 8 caracteres">
          <input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={form.nueva} onChange={set('nueva')} required />
        </Campo>
        <Campo etiqueta="Repite la contraseña nueva">
          <input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={form.repetir} onChange={set('repetir')} required />
        </Campo>
        <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Cambiar contraseña'}</button>
      </form>
    </>
  );
}
