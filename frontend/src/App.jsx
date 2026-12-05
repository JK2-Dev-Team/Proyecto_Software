import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import RutaProtegida from './components/RutaProtegida';
import Layout from './components/Layout';
import Login from './pages/Login';
import Ordenes from './pages/Ordenes';
import Citas from './pages/Citas';
import Inventario from './pages/Inventario';
import Clientes from './pages/Clientes';
import Reportes from './pages/Reportes';
import Usuarios from './pages/Usuarios';
import Procedimientos from './pages/Procedimientos';
import Solicitudes from './pages/Solicitudes';
import MiCuenta from './pages/MiCuenta';
import PortalCitas from './pages/portal/PortalCitas';
import PortalTrabajos from './pages/portal/PortalTrabajos';
import SoloRol, { Inicio } from './components/SoloRol';

const PERSONAL = ['admin', 'recepcionista'];

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RutaProtegida />}>
            <Route element={<Layout />}>
              <Route index element={<Inicio />} />
              <Route path="cuenta" element={<MiCuenta />} />
              <Route element={<SoloRol roles={PERSONAL} />}>
                <Route path="ordenes" element={<Ordenes />} />
                <Route path="solicitudes" element={<Solicitudes />} />
                <Route path="citas" element={<Citas />} />
                <Route path="inventario" element={<Inventario />} />
                <Route path="clientes" element={<Clientes />} />
                <Route path="reportes" element={<Reportes />} />
                <Route path="usuarios" element={<Usuarios />} />
                <Route path="procedimientos" element={<Procedimientos />} />
              </Route>
              <Route path="portal" element={<SoloRol roles={['cliente']} />}>
                <Route index element={<Navigate to="citas" replace />} />
                <Route path="citas" element={<PortalCitas />} />
                <Route path="trabajos" element={<PortalTrabajos />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
