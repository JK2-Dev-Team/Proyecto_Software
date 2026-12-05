import { useEffect, useState } from 'react';
import useCarga from '../hooks/useCarga';
import Modal from '../components/Modal';
import { Aviso, Campo, Vacio } from '../components/ui';
import { solicitudesService } from '../services/services';
import { mensajeError } from '../services/api';
import { formatoFechaHora } from '../constants';

const ESTADO = { pendiente: 'Por revisar', aceptada: 'Aceptada', rechazada: 'Rechazada' };
const CLASE = { pendiente: 'marca-estado bajo', aceptada: 'marca-estado ok', rechazada: 'marca-estado' };

// Solicitudes de trabajo que los clientes hacen desde el portal.
export default function Solicitudes() {
  const [verTodas, setVerTodas] = useState(false);
  const { datos, cargando, error, recargar } = useCarga(
    () => solicitudesService.listar(verTodas ? undefined : { estado: 'pendiente' }),
    [verTodas]
  );
  const [aviso, setAviso] = useState('');
  const [exito, setExito] = useState('');
  const [rechazando, setRechazando] = useState(null);
  const [ocupado, setOcupado] = useState(null);

  async function aceptar(s) {
    setAviso('');
    setExito('');
    setOcupado(s.id);
    try {
      const r = await solicitudesService.aceptar(s.id);
      setExito(`Solicitud aceptada: se creó la orden #${r.orden_id} en «Recibido». Búscala en Órdenes de trabajo.`);
      await recargar();
    } catch (err) {
      setAviso(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <div className="cabecera-pagina"><h1>Solicitudes de clientes</h1></div>
      <p className="suave intro-pagina">
        Trabajos que los clientes piden desde el portal. Al aceptar uno se crea su orden en «Recibido»;
        al rechazarlo, el cliente ve el motivo.
      </p>

      <label className="interruptor">
        <input type="checkbox" checked={verTodas} onChange={(e) => setVerTodas(e.target.checked)} />
        Mostrar también las ya respondidas
      </label>

      <Aviso onCerrar={() => setAviso('')}>{aviso}</Aviso>
      {exito && <Aviso tipo="exito" onCerrar={() => setExito('')}>{exito}</Aviso>}
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <p className="suave">Cargando solicitudes…</p>}
      {datos && datos.length === 0 && <Vacio titulo={verTodas ? 'Aún no hay solicitudes' : 'No hay solicitudes por revisar'} />}

      {datos && datos.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr><th>Fecha</th><th>Cliente</th><th>Trabajo</th><th>Detalles</th><th>Estado</th><th><span className="oculto">Acciones</span></th></tr>
            </thead>
            <tbody>
              {datos.map((s) => (
                <tr key={s.id}>
                  <td>{formatoFechaHora(s.creada_en)}</td>
                  <td>{s.cliente}</td>
                  <td>{s.procedimiento} × {s.unidades}</td>
                  <td className="suave">{s.descripcion || '—'}</td>
                  <td>
                    <span className={CLASE[s.estado]}>{ESTADO[s.estado]}</span>
                    {s.estado === 'aceptada' && s.orden_id && <div className="suave">Orden #{s.orden_id}</div>}
                    {s.estado === 'rechazada' && <div className="suave">{s.motivo_rechazo}</div>}
                  </td>
                  <td className="derecha acciones">
                    {s.estado === 'pendiente' && (
                      <>
                        <button className="boton chico" disabled={ocupado === s.id} onClick={() => aceptar(s)}>Aceptar</button>
                        <button className="boton chico texto" onClick={() => setRechazando(s)}>Rechazar</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Rechazar solicitud={rechazando} onCerrar={() => setRechazando(null)} onListo={async () => { setRechazando(null); await recargar(); }} />
    </>
  );
}

function Rechazar({ solicitud, onCerrar, onListo }) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { if (solicitud) { setMotivo(''); setError(''); } }, [solicitud]);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await solicitudesService.rechazar(solicitud.id, motivo.trim());
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal abierto={Boolean(solicitud)} titulo={solicitud ? `Rechazar solicitud de ${solicitud.cliente}` : ''} onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Motivo del rechazo" ayuda="El cliente lo verá en su portal">
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} required placeholder="Ej.: falta enviar la impresión" />
        </Campo>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Rechazar solicitud'}</button>
        </div>
      </form>
    </Modal>
  );
}
