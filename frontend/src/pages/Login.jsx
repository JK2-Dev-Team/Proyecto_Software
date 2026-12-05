import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { mensajeError } from '../services/api';
import { Aviso, Campo } from '../components/ui';

const REGISTRO_VACIO = { nombre: '', tipo: 'odontologo', telefono: '', email: '', password: '', confirmar: '' };

export default function Login() {
  const { usuario, entrar, registrarse } = useAuth();
  const navigate = useNavigate();
  const ubicacion = useLocation();
  const [modo, setModo] = useState('ingresar'); // 'ingresar' | 'registro'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registro, setRegistro] = useState(REGISTRO_VACIO);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to="/" replace />;

  const cambiarModo = (nuevo) => {
    setModo(nuevo);
    setError('');
  };
  const campo = (nombre) => (e) => setRegistro((r) => ({ ...r, [nombre]: e.target.value }));

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await entrar(email.trim(), password);
      navigate(ubicacion.state?.desde?.pathname ?? '/', { replace: true });
    } catch (err) {
      setError(
        err.response?.status === 401 ? 'El correo o la contraseña no coinciden.' : mensajeError(err)
      );
    } finally {
      setEnviando(false);
    }
  }

  async function crearCuenta(e) {
    e.preventDefault();
    setError('');
    if (registro.password !== registro.confirmar) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setEnviando(true);
    try {
      const { confirmar, ...datos } = registro; // eslint-disable-line no-unused-vars
      await registrarse({ ...datos, nombre: datos.nombre.trim(), email: datos.email.trim() });
      navigate('/', { replace: true }); // un cliente nuevo entra directo a su portal
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="login">
      <div className="login-marco">
        <aside className="login-presentacion" aria-hidden="true">
          <p className="login-sello">Laboratorio dental</p>
          <h2>Coronas, puentes y prótesis con trazabilidad de principio a fin.</h2>
          <ul>
            <li>Sigue cada trabajo por etapa, desde recibido hasta entregado.</li>
            <li>Agenda tus citas con el laboratorio en línea.</li>
            <li>Solicita trabajos nuevos sin llamadas ni papeles.</li>
          </ul>
        </aside>

        <div className="login-tarjeta">
          <h1>Laboratorio Dental Miguel Torres</h1>
          <div className="login-pestanas" role="tablist" aria-label="Acceso">
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'ingresar'}
              className={modo === 'ingresar' ? 'activa' : ''}
              onClick={() => cambiarModo('ingresar')}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'registro'}
              className={modo === 'registro' ? 'activa' : ''}
              onClick={() => cambiarModo('registro')}
            >
              Crear cuenta
            </button>
          </div>

          {modo === 'ingresar' ? (
            <form onSubmit={enviar}>
              <p className="suave">Ingresa para gestionar órdenes, citas e inventario.</p>
              <Aviso>{error}</Aviso>
              <Campo etiqueta="Correo electrónico">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
              </Campo>
              <Campo etiqueta="Contraseña">
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </Campo>
              <button className="boton bloque" disabled={enviando}>
                {enviando ? 'Ingresando…' : 'Ingresar'}
              </button>
              <p className="login-cambio">
                ¿Eres odontólogo o paciente y no tienes cuenta?{' '}
                <button type="button" className="enlace" onClick={() => cambiarModo('registro')}>Crea tu cuenta</button>
              </p>
            </form>
          ) : (
            <form onSubmit={crearCuenta}>
              <p className="suave">Crea tu cuenta de cliente para agendar citas y seguir tus trabajos.</p>
              <Aviso>{error}</Aviso>
              <Campo etiqueta="Nombre completo">
                <input value={registro.nombre} onChange={campo('nombre')} autoComplete="name" maxLength={120} required />
              </Campo>
              <div className="login-fila">
                <Campo etiqueta="Soy">
                  <select value={registro.tipo} onChange={campo('tipo')}>
                    <option value="odontologo">Odontólogo</option>
                    <option value="paciente">Paciente</option>
                  </select>
                </Campo>
                <Campo etiqueta="Teléfono (opcional)">
                  <input type="tel" value={registro.telefono} onChange={campo('telefono')} autoComplete="tel" maxLength={30} />
                </Campo>
              </div>
              <Campo etiqueta="Correo electrónico">
                <input type="email" value={registro.email} onChange={campo('email')} autoComplete="email" required />
              </Campo>
              <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 8 caracteres.">
                <input type="password" value={registro.password} onChange={campo('password')} autoComplete="new-password" minLength={8} maxLength={72} required />
              </Campo>
              <Campo etiqueta="Repite la contraseña">
                <input type="password" value={registro.confirmar} onChange={campo('confirmar')} autoComplete="new-password" minLength={8} maxLength={72} required />
              </Campo>
              <button className="boton bloque" disabled={enviando}>
                {enviando ? 'Creando tu cuenta…' : 'Crear cuenta'}
              </button>
              <p className="login-cambio">
                ¿Ya tienes cuenta?{' '}
                <button type="button" className="enlace" onClick={() => cambiarModo('ingresar')}>Inicia sesión</button>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
