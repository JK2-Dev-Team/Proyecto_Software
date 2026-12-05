import { useEffect, useState } from 'react';
import useCarga from '../../hooks/useCarga';
import Modal from '../../components/Modal';
import { Aviso, Campo, Vacio } from '../../components/ui';
import { portalService } from '../../services/services';
import { mensajeError } from '../../services/api';
import { ESTADOS, etiquetaEstado, formatoFechaHora, soloFecha } from '../../constants';

const ESTADO_SOLICITUD = { pendiente: 'En revisión', aceptada: 'Aceptada', rechazada: 'Rechazada' };
const CLASE_SOLICITUD = { pendiente: 'marca-estado bajo', aceptada: 'marca-estado ok', rechazada: 'marca-estado' };

export default function PortalTrabajos() {
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const [ordenes, solicitudes, procedimientos] = await Promise.all([
      portalService.ordenes(),
      portalService.solicitudes(),
      portalService.procedimientos(),
    ]);
    return { ordenes, solicitudes, procedimientos };
  }, []);
  const [solicitando, setSolicitando] = useState(false);

  const ordenes = datos?.ordenes ?? [];
  const solicitudes = (datos?.solicitudes ?? []).filter((s) => s.estado !== 'aceptada'); // las aceptadas ya son trabajos

  return (
    <>
      <div className="cabecera-pagina">
        <h1>Mis trabajos</h1>
        <button className="boton" onClick={() => setSolicitando(true)}>Solicitar trabajo</button>
      </div>
      <p className="suave intro-pagina">Sigue en qué etapa va cada trabajo. Los que solicitas aparecen aquí cuando el laboratorio los acepta.</p>

      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <p className="suave">Cargando tus trabajos…</p>}

      {solicitudes.length > 0 && (
        <section className="bloque-portal">
          <h2>Solicitudes</h2>
          <div className="tabla-envoltorio">
            <table>
              <thead><tr><th>Fecha</th><th>Trabajo</th><th>Estado</th></tr></thead>
              <tbody>
                {solicitudes.map((s) => (
                  <tr key={s.id}>
                    <td>{formatoFechaHora(s.creada_en)}</td>
                    <td>{s.procedimiento} × {s.unidades}</td>
                    <td>
                      <span className={CLASE_SOLICITUD[s.estado]}>{ESTADO_SOLICITUD[s.estado]}</span>
                      {s.estado === 'rechazada' && s.motivo_rechazo && <div className="suave">Motivo: {s.motivo_rechazo}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {datos && ordenes.length === 0 && (
        <Vacio titulo="Aún no tienes trabajos en el laboratorio">
          <p>Pide uno con «Solicitar trabajo».</p>
        </Vacio>
      )}

      {ordenes.length > 0 && (
        <section className="bloque-portal">
          <h2>Trabajos en el laboratorio</h2>
          <ul className="trabajos">
            {ordenes.map((o) => <Trabajo key={o.id} orden={o} />)}
          </ul>
        </section>
      )}

      <SolicitarTrabajo
        abierto={solicitando}
        procedimientos={datos?.procedimientos ?? []}
        onCerrar={() => setSolicitando(false)}
        onListo={async () => { setSolicitando(false); await recargar(); }}
      />
    </>
  );
}

function Trabajo({ orden }) {
  const paso = ESTADOS.findIndex((e) => e.id === orden.estado);
  return (
    <li className="trabajo">
      <div className="trabajo-cabeza">
        <h3>{orden.procedimiento} × {orden.unidades} <span className="suave">· Orden #{orden.id}</span></h3>
        <span className="marca-estado ok">{etiquetaEstado(orden.estado)}</span>
      </div>
      {orden.descripcion && <p className="suave">{orden.descripcion}</p>}
      {/* Etapas del trabajo: las ya cumplidas se marcan */}
      <ol className="etapas" aria-label={`Etapa ${paso + 1} de ${ESTADOS.length}: ${etiquetaEstado(orden.estado)}`}>
        {ESTADOS.map((e, i) => (
          <li key={e.id} className={i < paso ? 'hecha' : i === paso ? 'actual' : ''}>{e.etiqueta}</li>
        ))}
      </ol>
      <p className="suave chico-texto">
        Recibido el {formatoFechaHora(orden.created_at)}
        {orden.fecha_entrega_estimada && ` · Entrega estimada: ${soloFecha(orden.fecha_entrega_estimada).toLocaleDateString('es-CO')}`}
      </p>
    </li>
  );
}

function SolicitarTrabajo({ abierto, procedimientos, onCerrar, onListo }) {
  const [form, setForm] = useState({ tipo_procedimiento_id: '', unidades: 1, descripcion: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const set = (c) => (e) => setForm((f) => ({ ...f, [c]: e.target.value }));

  useEffect(() => { if (abierto) { setForm({ tipo_procedimiento_id: '', unidades: 1, descripcion: '' }); setError(''); } }, [abierto]);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await portalService.solicitarTrabajo({
        tipo_procedimiento_id: Number(form.tipo_procedimiento_id),
        unidades: Number(form.unidades),
        descripcion: form.descripcion.trim() || undefined,
      });
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Solicitar trabajo" onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Tipo de trabajo">
          <select value={form.tipo_procedimiento_id} onChange={set('tipo_procedimiento_id')} required>
            <option value="">Elige un trabajo</option>
            {procedimientos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Unidades" ayuda="Por ejemplo, cuántas coronas">
          <input type="number" min="1" max="50" step="1" value={form.unidades} onChange={set('unidades')} required />
        </Campo>
        <Campo etiqueta="Indicaciones" ayuda="Color, paciente, fecha deseada u otros detalles">
          <textarea rows="3" value={form.descripcion} onChange={set('descripcion')} maxLength={1000} />
        </Campo>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</button>
        </div>
      </form>
    </Modal>
  );
}
