import { useEffect, useState } from 'react';
import useCarga from '../hooks/useCarga';
import Modal from '../components/Modal';
import { Aviso, Campo, Vacio } from '../components/ui';
import { clientesService } from '../services/services';
import { mensajeError } from '../services/api';

export default function Clientes() {
  const { datos, cargando, error, recargar } = useCarga(() => clientesService.listar());
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState(null);

  return (
    <>
      <div className="cabecera-pagina">
        <h1>Clientes</h1>
        <button className="boton" onClick={() => setCreando(true)}>Nuevo cliente</button>
      </div>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <p className="suave">Cargando clientes…</p>}
      {datos && datos.length === 0 && (
        <Vacio titulo="Aún no hay clientes">
          <p>Registra a los odontólogos y pacientes para poder crear citas y órdenes.</p>
        </Vacio>
      )}
      {datos && datos.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead><tr><th>Nombre</th><th>Tipo</th><th>Teléfono</th><th>Correo</th><th><span className="oculto">Acciones</span></th></tr></thead>
            <tbody>
              {datos.map((c) => (
                <tr key={c.id}><td>{c.nombre}</td><td>{c.tipo === 'odontologo' ? 'Odontólogo' : 'Paciente'}</td><td>{c.telefono || '—'}</td><td>{c.email || '—'}</td>
                  <td className="derecha"><button className="boton chico secundario" onClick={() => setEditando(c)}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormularioCliente abierto={creando} onCerrar={() => setCreando(false)} onListo={async () => { setCreando(false); await recargar(); }} />
      <FormularioCliente abierto={Boolean(editando)} cliente={editando} onCerrar={() => setEditando(null)} onListo={async () => { setEditando(null); await recargar(); }} />
    </>
  );
}

// Sin `cliente` crea uno nuevo; con `cliente` edita ese.
function FormularioCliente({ abierto, cliente, onCerrar, onListo }) {
  const [form, setForm] = useState({ nombre: '', tipo: 'odontologo', telefono: '', email: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const set = (c) => (e) => setForm((f) => ({ ...f, [c]: e.target.value }));

  useEffect(() => {
    if (!abierto) return;
    setForm(cliente
      ? { nombre: cliente.nombre, tipo: cliente.tipo, telefono: cliente.telefono || '', email: cliente.email || '' }
      : { nombre: '', tipo: 'odontologo', telefono: '', email: '' });
    setError('');
  }, [abierto, cliente]);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const d = {
        nombre: form.nombre.trim(),
        tipo: form.tipo,
        telefono: form.telefono.trim() || null,
        email: form.email.trim() || null,
      };
      if (cliente) await clientesService.actualizar(cliente.id, d);
      else await clientesService.crear(d);
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo={cliente ? `Editar a ${cliente.nombre}` : 'Nuevo cliente'} onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Nombre"><input value={form.nombre} onChange={set('nombre')} required /></Campo>
        <Campo etiqueta="Tipo de cliente">
          <select value={form.tipo} onChange={set('tipo')}>
            <option value="odontologo">Odontólogo</option>
            <option value="paciente">Paciente</option>
          </select>
        </Campo>
        <Campo etiqueta="Teléfono"><input type="tel" value={form.telefono} onChange={set('telefono')} /></Campo>
        <Campo etiqueta="Correo electrónico"><input type="email" value={form.email} onChange={set('email')} /></Campo>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : cliente ? 'Guardar cambios' : 'Guardar cliente'}</button>
        </div>
      </form>
    </Modal>
  );
}
