"""
Pruebas de carga y estrés del Sistema del Laboratorio Dental Miguel Torres (Locust).

Simula al personal del laboratorio (recepcionistas) usando el core del negocio:
  - Lecturas (GET):  tablero de órdenes, inventario, agenda de citas y alertas de stock.
  - Escrituras (POST/PATCH): crear órdenes de trabajo y agendar + confirmar citas.

Dos escenarios, elegidos con la variable ESCENARIO:
  - carga  (Load Test):   sube gradualmente hasta 25 VUs y los mantiene. Objetivo: p95 < 500 ms y error < 1 %.
  - estres (Stress Test): sube en escalones (10, 25, 50, 75, 100 VUs...) hasta ver degradación,
                          y al final baja a 10 VUs para ver si el sistema se recupera.

Variables de entorno:
  CARGA_EMAIL, CARGA_PASSWORD  credenciales del usuario de carga (lo crea backend/scripts/seed-demo.js)
  ESCENARIO                    carga | estres (por defecto: carga)
  VUS_CARGA                    VUs del escenario de carga (por defecto 25)
  DURACION_SEG                 duración total de la prueba de carga en segundos (por defecto 300)
  MAX_VUS                      VUs máximos del escenario de estrés (por defecto 100)
  ESCALON_SEG                  duración de cada escalón del estrés en segundos (por defecto 60)

Uso recomendado: el script ejecutar-pruebas.ps1 (ver README.md de esta carpeta).
"""
import os
import random
from datetime import datetime, timedelta, timezone

import gevent
from locust import HttpUser, LoadTestShape, between, events, task

EMAIL = os.getenv("CARGA_EMAIL", "carga@labdental.test")
PASSWORD = os.getenv("CARGA_PASSWORD", "")
ESCENARIO = os.getenv("ESCENARIO", "carga").lower()

# Objetivo (SLO) de la prueba de carga
SLO_P95_MS = 500
SLO_ERROR_PCT = 1.0

COLOMBIA = timezone(timedelta(hours=-5))


def json_o_none(res):
    try:
        return res.json()
    except ValueError:
        return None


# Qué significa cada código del login y qué revisar (se imprime una sola vez)
PISTAS_LOGIN = {
    0: "No hubo respuesta (timeout o conexión rechazada). Revisa la URL y que el servicio esté activo en Render.",
    400: "Faltan el correo o la contraseña: define CARGA_PASSWORD en esta misma ventana de PowerShell.",
    401: "Credenciales inválidas: el usuario de carga no existe en la base de PRODUCCIÓN o la contraseña no coincide. "
         "Corre backend/scripts/seed-demo.js con el .env apuntando a la Supabase que usa Render y la MISMA contraseña.",
    404: "La ruta no existe: la URL debe ser la raíz del backend (https://xxx.onrender.com), sin /api al final.",
    429: "Límite de peticiones (rate limit) del servidor: espera unos minutos y baja los VUs.",
    500: "Error interno del backend: la API no pudo consultar la base de datos o firmar el token. "
         "Mira en Render > Logs la línea 'Error interno: ...' (suele ser DATABASE_URL o JWT_SECRET en Render).",
    502: "Render no pudo atender (servicio reiniciándose o sin memoria). Revisa Render > Events y Logs.",
    503: "Servicio no disponible en Render (arrancando o suspendido). Espera y vuelve a intentar.",
}

_abortado = False


def abortar_prueba(environment, titulo, res=None, pista=None):
    """Detiene toda la prueba e imprime el diagnóstico UNA sola vez (en vez de un error por cada VU)."""
    global _abortado
    if _abortado:
        return
    _abortado = True
    codigo = res.status_code if res is not None else 0
    cuerpo = json_o_none(res) if res is not None else None
    mensaje = cuerpo.get("error") or cuerpo.get("message") if isinstance(cuerpo, dict) else None
    if mensaje is None and res is not None:
        mensaje = (res.text or "")[:200]
    if pista is None:
        pista = PISTAS_LOGIN.get(codigo, "Revisa Render > Logs.")
    print("\n================ PRUEBA DETENIDA ================")
    print(titulo + (f": HTTP {codigo}" if res is not None else ""))
    if res is not None:
        print(f"Respuesta del servidor: {mensaje}")
    print(f"Qué revisar: {pista}")
    print("=================================================\n")
    environment.process_exit_code = 2
    gevent.spawn(environment.runner.quit)


class PersonalLaboratorio(HttpUser):
    """Un recepcionista: inicia sesión una vez y luego trabaja con pausas de 1 a 3 s (think time)."""

    wait_time = between(1, 3)

    def on_start(self):
        if _abortado:
            self._esperar_fin()
        if not PASSWORD:
            abortar_prueba(self.environment, "Falta CARGA_PASSWORD",
                           pista="Escribe la contraseña en la MISMA ventana de PowerShell (el script la pide oculta).")
            self._esperar_fin()
        with self.client.post(
            "/api/auth/login",
            json={"email": EMAIL, "password": PASSWORD},
            name="/api/auth/login",
            catch_response=True,
        ) as res:
            datos = json_o_none(res)
            if res.status_code != 200 or not datos or "token" not in datos:
                res.failure(f"Login falló: HTTP {res.status_code}")
                abortar_prueba(self.environment, "El login del usuario de carga falló", res)
                self._esperar_fin()
            res.success()
        self.client.headers["Authorization"] = f"Bearer {datos['token']}"

        # Catálogos que necesita para crear órdenes y citas
        self.clientes = self._lista("/api/clientes", "/api/clientes")
        self.procedimientos = self._lista("/api/procedimientos", "/api/procedimientos")
        if not self.clientes or not self.procedimientos:
            # sin clientes o procedimientos no hay escenario realista
            abortar_prueba(self.environment, "No hay clientes o procedimientos en la base",
                           pista="Corre backend/scripts/seed-demo.js contra la base de producción (Supabase).")
            self._esperar_fin()

    def _esperar_fin(self):
        """Deja a este VU quieto (sin errores ni trazas) mientras Locust detiene la prueba."""
        while True:
            gevent.sleep(3600)

    def _lista(self, ruta, nombre):
        """GET que debe devolver una lista JSON (un 200 con otra cosa es un falso positivo)."""
        with self.client.get(ruta, name=nombre, catch_response=True) as res:
            datos = json_o_none(res)
            if res.status_code != 200:
                res.failure(f"HTTP {res.status_code}")
                return []
            if not isinstance(datos, list):
                res.failure("La respuesta no es una lista JSON")
                return []
            res.success()
            return datos

    # ---------- Lecturas (≈ 70 % del tráfico) ----------

    @task(4)
    def tablero_ordenes(self):
        self._lista("/api/ordenes", "/api/ordenes")

    @task(3)
    def consultar_inventario(self):
        self._lista("/api/inventario", "/api/inventario")

    @task(3)
    def agenda_citas(self):
        self._lista("/api/citas?estado=pendiente", "/api/citas?estado=pendiente")

    @task(1)
    def alertas_stock(self):
        self._lista("/api/inventario/alertas", "/api/inventario/alertas")

    # ---------- Escrituras (≈ 30 % del tráfico) ----------

    @task(2)
    def crear_orden(self):
        """Transacción: INSERT de la orden + INSERT en el historial de estados (BEGIN/COMMIT)."""
        cuerpo = {
            "cliente_id": random.choice(self.clientes)["id"],
            "tipo_procedimiento_id": random.choice(self.procedimientos)["id"],
            "unidades": random.randint(1, 4),
            "descripcion": "[CARGA] orden generada por Locust",
        }
        with self.client.post("/api/ordenes", json=cuerpo, name="/api/ordenes", catch_response=True) as res:
            datos = json_o_none(res)
            if res.status_code != 201:
                res.failure(f"HTTP {res.status_code}")
            elif not datos or datos.get("estado") != "recibido":
                res.failure("La orden no quedó en estado 'recibido'")
            else:
                res.success()

    @task(2)
    def agendar_y_confirmar_cita(self):
        """Transacción de negocio de 2 peticiones: POST de la cita + PATCH para confirmarla."""
        # Fecha aleatoria en el futuro lejano para no chocar con citas reales ni entre VUs
        fecha = datetime(2030, 1, 1, 8, tzinfo=COLOMBIA) + timedelta(
            days=random.randint(0, 3000), minutes=random.randint(0, 600), seconds=random.randint(0, 59)
        )
        cuerpo = {
            "cliente_id": random.choice(self.clientes)["id"],
            "fecha_hora": fecha.isoformat(),
            "motivo": "Cita de prueba de carga",
            "notas": "[CARGA] generada por Locust",
        }
        with self.client.post("/api/citas", json=cuerpo, name="/api/citas", catch_response=True) as res:
            datos = json_o_none(res)
            if res.status_code != 201 or not datos or "id" not in datos:
                res.failure(f"HTTP {res.status_code}")
                return
            res.success()

        with self.client.patch(
            f"/api/citas/{datos['id']}/estado",
            json={"estado": "confirmada"},
            name="/api/citas/[id]/estado",
            catch_response=True,
        ) as res:
            confirmada = json_o_none(res)
            if res.status_code != 200:
                res.failure(f"HTTP {res.status_code}")
            elif not confirmada or confirmada.get("estado") != "confirmada":
                res.failure("La cita no quedó confirmada")
            else:
                res.success()


class Escenario(LoadTestShape):
    """Curva de usuarios según ESCENARIO. Cada etapa: (segundo final, VUs, VUs nuevos por segundo)."""

    def __init__(self):
        super().__init__()
        if ESCENARIO == "estres":
            maximo = int(os.getenv("MAX_VUS", "100"))
            escalon = int(os.getenv("ESCALON_SEG", "60"))
            niveles = [n for n in (10, 25, 50, 75, 100, 150, 200, 300) if n < maximo] + [maximo]
            self.etapas = []
            t = 0
            for vus in niveles:
                t += escalon
                self.etapas.append((t, vus, 2))
            self.etapas.append((t + escalon, 10, 5))  # recuperación: ¿vuelve a la normalidad al bajar?
        else:
            vus = int(os.getenv("VUS_CARGA", "25"))
            duracion = int(os.getenv("DURACION_SEG", "300"))
            # Subida gradual de 1 VU por segundo y luego carga sostenida (por defecto 5 min en total)
            self.etapas = [(min(60, duracion), vus, 1), (duracion, vus, 1)]

    def tick(self):
        t = self.get_run_time()
        for fin, vus, ritmo in self.etapas:
            if t < fin:
                return vus, ritmo
        return None  # termina la prueba


@events.quitting.add_listener
def veredicto(environment, **_):
    """Al terminar imprime las métricas obligatorias y, en la prueba de carga, si cumplió el SLO."""
    total = environment.stats.total
    if _abortado or total.num_requests == 0:
        return  # la prueba se detuvo por un error de configuración: no hay métricas que reportar
    p50 = total.get_response_time_percentile(0.50)
    p95 = total.get_response_time_percentile(0.95)
    p99 = total.get_response_time_percentile(0.99)
    error_pct = 100.0 * total.fail_ratio
    vus_max = max((e[1] for e in getattr(environment.shape_class, "etapas", [])), default=0)

    print("\n================ RESUMEN ================")
    print(f"Escenario: {ESCENARIO}   VUs máximos: {vus_max}")
    print(f"Peticiones: {total.num_requests}   Fallidas: {total.num_failures}")
    print(f"RPS promedio: {total.total_rps:.1f}")
    print(f"Latencia p50: {p50:.0f} ms   p95: {p95:.0f} ms   p99: {p99:.0f} ms")
    print(f"Tasa de error: {error_pct:.2f} %")
    errores = {}
    for err in environment.stats.errors.values():
        errores[err.error] = errores.get(err.error, 0) + err.occurrences
    for texto, veces in sorted(errores.items(), key=lambda x: -x[1])[:5]:
        print(f"  - {veces} x {texto}")

    if ESCENARIO == "carga":
        cumple = p95 < SLO_P95_MS and error_pct < SLO_ERROR_PCT
        print(f"SLO (p95 < {SLO_P95_MS} ms y error < {SLO_ERROR_PCT} %): {'CUMPLE' if cumple else 'NO CUMPLE'}")
        if not cumple:
            environment.process_exit_code = 1
    print("=========================================\n")
