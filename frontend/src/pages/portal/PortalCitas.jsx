import { useEffect, useState } from 'react';
import useCarga from '../../hooks/useCarga';
import Modal from '../../components/Modal';
import { Aviso, Campo, Vacio } from '../../components/ui';
import { portalService } from '../../services/services';
import { mensajeError } from '../../services/api';
import { ESTADOS_CITA, formatoFechaHora } from '../../constants';

const CANCELABLES = ['pendiente', 'confirmada'];

// Valor mínimo para <input type="datetime-local">: ahora, en la hora local del navegador.
function ahoraLocal() {
  const d = new Date(Date.now() + 5 * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PortalCitas() {
  const { datos, cargando, error, recargar } = useCarga(() => portalService.citas(), []);
  const [solicitando, setSolicitando] = useState(false);
  const [aviso, setAviso] = useState('');

  const ahora = Date.now();
  const citas = [...(datos ?? [])].sort((a, b) => new Date(b.fecha_hora) - new Date(a.fecha_hora));

  async function cancelar(c) {
    setAviso('');
    try {
      await portalService.cancelarCita(c.id);
      await recargar();
    } catch (err) {
      setAviso(mensajeError(err));
    }
  }

  return (
    <>
      <div className="cabecera-pagina">
        <h1>Mis citas</h1>
        <button className="boton" onClick={() => setSolicitando(true)}>Solicitar cita</button>
      </div>
      <p className="suave intro-pagina">Las citas que solicitas quedan «Pendientes» hasta que el laboratorio las confirme.</p>

      <Aviso onCerrar={() => setAviso('')}>{aviso}</Aviso>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <p className="suave">Cargando tus citas…</p>}
      {datos && citas.length === 0 && (
        <Vacio titulo="Aún no tienes citas">
          <p>Solicita la primera con «Solicitar cita».</p>
        </Vacio>
      )}

      {citas.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead><tr><th>Fecha y hora</th><th>Motivo</th><th>Estado</th><th><span className="oculto">Acciones</span></th></tr></thead>
            <tbody>
              {citas.map((c) => (
                <tr key={c.id}>
                  <td>{formatoFechaHora(c.fecha_hora)}</td>
                  <td>{c.motivo}</td>
                  <td><span className={`marca-estado cita-${c.estado}`}>{ESTADOS_CITA[c.estado] ?? c.estado}</span></td>
                  <td className="derecha">
                    {CANCELABLES.includes(c.estado) && new Date(c.fecha_hora).getTime() > ahora && (
                      <button className="boton chico texto" onClick={() => cancelar(c)}>Cancelar cita</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SolicitarCita abierto={solicitando} onCerrar={() => setSolicitando(false)} onListo={async () => { setSolicitando(false); await recargar(); }} />
    </>
  );
}

function SolicitarCita({ abierto, onCerrar, onListo }) {
  const [form, setForm] = useState({ fecha_hora: '', motivo: '', notas: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const set = (c) => (e) => setForm((f) => ({ ...f, [c]: e.target.value }));

  useEffect(() => { if (abierto) { setForm({ fecha_hora: '', motivo: '', notas: '' }); setError(''); } }, [abierto]);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await portalService.solicitarCita({
        fecha_hora: new Date(form.fecha_hora).toISOString(),
        motivo: form.motivo.trim(),
        notas: form.notas.trim() || undefined,
      });
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Solicitar cita" onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Fecha y hora">
          <input type="datetime-local" min={ahoraLocal()} value={form.fecha_hora} onChange={set('fecha_hora')} required />
        </Campo>
        <Campo etiqueta="Motivo" ayuda="Por ejemplo: entrega de impresión, prueba de metal">
          <input value={form.motivo} onChange={set('motivo')} maxLength={255} required />
        </Campo>
        <Campo etiqueta="Notas para el laboratorio"><textarea rows="3" value={form.notas} onChange={set('notas')} /></Campo>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Enviando…' : 'Solicitar cita'}</button>
        </div>
      </form>
    </Modal>
  );
}
