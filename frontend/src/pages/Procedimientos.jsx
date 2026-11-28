import { useEffect, useState } from 'react';
import useCarga from '../hooks/useCarga';
import Modal from '../components/Modal';
import { Aviso, Campo, Vacio } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { inventarioService, procedimientosService } from '../services/services';
import { mensajeError } from '../services/api';
import { formatoNumero } from '../constants';

const MODOS = [
  { id: 'por_unidad', texto: 'Por cada unidad' },
  { id: 'fijo', texto: 'Fijo por orden' },
];

// "2 g por unidad" / "50 g por orden"
const describir = (r) => `${formatoNumero(r.cantidad)} ${r.unidad} ${r.modo_consumo === 'fijo' ? 'por orden' : 'por unidad'}`;

export default function Procedimientos() {
  const { esAdmin } = useAuth();
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const [procedimientos, insumos] = await Promise.all([procedimientosService.listar(), inventarioService.listar()]);
    return { procedimientos, insumos };
  }, []);
  const [creando, setCreando] = useState(false);
  const [renombrando, setRenombrando] = useState(null);
  const [receta, setReceta] = useState(null);

  if (!esAdmin) {
    return (
      <>
        <div className="cabecera-pagina"><h1>Procedimientos y recetas</h1></div>
        <Aviso tipo="alerta">Solo el administrador puede configurar los procedimientos y sus recetas.</Aviso>
      </>
    );
  }

  const procedimientos = datos?.procedimientos ?? [];

  return (
    <>
      <div className="cabecera-pagina">
        <h1>Procedimientos y recetas</h1>
        <button className="boton" onClick={() => setCreando(true)}>Nuevo procedimiento</button>
      </div>
      <p className="suave intro-pagina">
        La receta dice qué insumos gasta cada procedimiento. Cuando una orden pasa a <b>modelado</b>, el sistema
        descuenta del inventario lo que indica su receta.
      </p>

      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <p className="suave">Cargando procedimientos…</p>}
      {datos && procedimientos.length === 0 && <Vacio titulo="Aún no hay procedimientos" />}

      {procedimientos.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr><th>Procedimiento</th><th>Receta de insumos</th><th><span className="oculto">Acciones</span></th></tr>
            </thead>
            <tbody>
              {procedimientos.map((p) => (
                <tr key={p.id}>
                  <td>
                    <b>{p.nombre}</b>
                    {p.descripcion && <div className="suave">{p.descripcion}</div>}
                  </td>
                  <td>
                    {p.receta.length === 0
                      ? <span className="marca-estado bajo">Sin receta: no descuenta insumos</span>
                      : (
                        <ul className="receta-lista">
                          {p.receta.map((r) => <li key={r.insumo_id}><b>{r.insumo}</b>: {describir(r)}</li>)}
                        </ul>
                      )}
                  </td>
                  <td className="derecha acciones">
                    <button className="boton chico secundario" onClick={() => setRenombrando(p)}>Renombrar</button>
                    <button className="boton chico" onClick={() => setReceta(p)}>Editar receta</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DatosProcedimiento abierto={creando} onCerrar={() => setCreando(false)} onListo={async () => { setCreando(false); await recargar(); }} />
      <DatosProcedimiento abierto={Boolean(renombrando)} procedimiento={renombrando} onCerrar={() => setRenombrando(null)} onListo={async () => { setRenombrando(null); await recargar(); }} />
      <EditorReceta
        procedimiento={receta}
        insumos={datos?.insumos ?? []}
        onCerrar={() => setReceta(null)}
        onListo={async () => { setReceta(null); await recargar(); }}
      />
    </>
  );
}

function DatosProcedimiento({ abierto, procedimiento, onCerrar, onListo }) {
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    setNombre(procedimiento?.nombre ?? '');
    setDescripcion(procedimiento?.descripcion ?? '');
    setError('');
  }, [abierto, procedimiento]);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const d = { nombre: nombre.trim(), descripcion: descripcion.trim() || null };
      if (procedimiento) await procedimientosService.actualizar(procedimiento.id, d);
      else await procedimientosService.crear(d);
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo={procedimiento ? `Renombrar ${procedimiento.nombre}` : 'Nuevo procedimiento'} onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Nombre del procedimiento"><input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} required /></Campo>
        <Campo etiqueta="Descripción"><input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={255} /></Campo>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

const lineaVacia = () => ({ insumo_id: '', cantidad: '', modo_consumo: 'por_unidad' });

function EditorReceta({ procedimiento, insumos, onCerrar, onListo }) {
  const [lineas, setLineas] = useState([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!procedimiento) return;
    setLineas(procedimiento.receta.length
      ? procedimiento.receta.map((r) => ({ insumo_id: String(r.insumo_id), cantidad: String(r.cantidad), modo_consumo: r.modo_consumo }))
      : [lineaVacia()]);
    setError('');
  }, [procedimiento]);

  const cambiar = (i, campo) => (e) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: e.target.value } : l)));
  const quitar = (i) => setLineas((ls) => ls.filter((_, j) => j !== i));
  const unidadDe = (id) => insumos.find((x) => String(x.id) === id)?.unidad ?? '';

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      // Las líneas sin insumo elegido se ignoran: así se puede dejar la receta vacía.
      const receta = lineas
        .filter((l) => l.insumo_id)
        .map((l) => ({ insumo_id: Number(l.insumo_id), cantidad: Number(l.cantidad), modo_consumo: l.modo_consumo }));
      await procedimientosService.guardarReceta(procedimiento.id, receta);
      await onListo();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal ancho abierto={Boolean(procedimiento)} titulo={procedimiento ? `Receta de ${procedimiento.nombre}` : ''} onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Aviso>{error}</Aviso>
        <p className="suave chico-texto">
          «Por cada unidad» se multiplica por las unidades de la orden (ej.: 2 g de cerámica por corona).
          «Fijo por orden» se gasta una sola vez (ej.: 50 g de yeso por orden).
        </p>
        {insumos.length === 0 && <Aviso tipo="alerta">Primero registra insumos en Inventario.</Aviso>}
        <div className="receta-editor">
          {lineas.map((l, i) => (
            <fieldset key={i} className="receta-linea">
              <legend className="oculto">Insumo {i + 1}</legend>
              <Campo etiqueta={`Insumo ${i + 1}`}>
                <select aria-label={`Insumo ${i + 1}`} value={l.insumo_id} onChange={cambiar(i, 'insumo_id')}>
                  <option value="">Elige un insumo</option>
                  {insumos.map((x) => <option key={x.id} value={x.id}>{x.nombre} ({x.unidad})</option>)}
                </select>
              </Campo>
              <Campo etiqueta={`Cantidad${l.insumo_id ? ` (${unidadDe(l.insumo_id)})` : ''}`}>
                <input aria-label={`Cantidad del insumo ${i + 1}`} type="number" step="any" min="0.001" value={l.cantidad} onChange={cambiar(i, 'cantidad')} required={Boolean(l.insumo_id)} />
              </Campo>
              <Campo etiqueta="Cómo se gasta">
                <select aria-label={`Cómo se gasta el insumo ${i + 1}`} value={l.modo_consumo} onChange={cambiar(i, 'modo_consumo')}>
                  {MODOS.map((m) => <option key={m.id} value={m.id}>{m.texto}</option>)}
                </select>
              </Campo>
              <button type="button" className="boton chico texto quitar" onClick={() => quitar(i)} aria-label={`Quitar insumo ${i + 1}`}>Quitar</button>
            </fieldset>
          ))}
        </div>
        <button type="button" className="boton chico secundario" onClick={() => setLineas((ls) => [...ls, lineaVacia()])}>+ Agregar insumo</button>
        <div className="pie-modal">
          <button type="button" className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar receta'}</button>
        </div>
      </form>
    </Modal>
  );
}
