import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { inventarioService, solicitudesService } from '../services/services';

const ENLACES = [
  { a: '/ordenes', texto: 'Órdenes de trabajo' },
  { a: '/solicitudes', texto: 'Solicitudes', conSolicitudes: true },
  { a: '/citas', texto: 'Citas' },
  { a: '/inventario', texto: 'Inventario', conAlertas: true },
  { a: '/clientes', texto: 'Clientes' },
  { a: '/reportes', texto: 'Reportes' },
  { a: '/procedimientos', texto: 'Procedimientos', soloAdmin: true },
  { a: '/usuarios', texto: 'Usuarios', soloAdmin: true },
];

// Menú del portal de clientes
const ENLACES_PORTAL = [
  { a: '/portal/citas', texto: 'Mis citas' },
  { a: '/portal/trabajos', texto: 'Mis trabajos' },
  { a: '/cuenta', texto: 'Mi cuenta' },
];

const NOMBRE_ROL = { admin: 'Administrador', recepcionista: 'Recepción', cliente: 'Cliente' };

export default function Layout() {
  const { usuario, salir, esAdmin } = useAuth();
  const { pathname } = useLocation();
  const [alertas, setAlertas] = useState(0);
  const [solicitudes, setSolicitudes] = useState(0);
  const esCliente = usuario?.rol === 'cliente';

  // Los conteos se refrescan al cambiar de sección (solo para el personal).
  useEffect(() => {
    if (esCliente) return undefined;
    let vivo = true;
    inventarioService.alertas().then((a) => vivo && setAlertas(a.length)).catch(() => {});
    solicitudesService.pendientes().then((r) => vivo && setSolicitudes(r.pendientes)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [pathname, esCliente]);

  const enlaces = esCliente ? ENLACES_PORTAL : ENLACES.filter((e) => !e.soloAdmin || esAdmin);

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <strong>Laboratorio Dental</strong>
          <span>Miguel Torres</span>
        </div>
        <nav aria-label="Secciones">
          {enlaces.map((e) => (
            <NavLink key={e.a} to={e.a}>
              {e.texto}
              {e.conAlertas && alertas > 0 && (
                <span className="pastilla" aria-label={`${alertas} insumos con stock bajo`}>
                  {alertas}
                </span>
              )}
              {e.conSolicitudes && solicitudes > 0 && (
                <span className="pastilla" aria-label={`${solicitudes} solicitudes por revisar`}>
                  {solicitudes}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sesion">
          <span>{usuario?.nombre || usuario?.email}</span>
          <small>{NOMBRE_ROL[usuario?.rol] ?? usuario?.rol}</small>
          {!esCliente && <Link className="enlace-cuenta" to="/cuenta">Cambiar mi contraseña</Link>}
          <button type="button" onClick={salir}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
