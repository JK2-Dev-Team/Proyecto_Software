import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Lleva a cada quien a su parte de la aplicación: el personal no entra al portal y los clientes no entran
// a las pantallas del laboratorio. (La API lo impide igual; esto evita mostrar pantallas que fallarían.)
export const inicioDe = (usuario) => (usuario?.rol === 'cliente' ? '/portal/citas' : '/ordenes');

export default function SoloRol({ roles }) {
  const { usuario } = useAuth();
  return roles.includes(usuario?.rol) ? <Outlet /> : <Navigate to={inicioDe(usuario)} replace />;
}

export function Inicio() {
  const { usuario } = useAuth();
  return <Navigate to={inicioDe(usuario)} replace />;
}
