# Informe de pruebas de carga y estrés

**Proyecto:** Sistema de gestión de citas, órdenes de trabajo e inventario — Laboratorio Dental Miguel Torres
**Herramienta:** Locust 2.48 (`pruebas-carga/locustfile.py`)
**Fecha de las corridas:** 2026-12-04 (carga 20:29–20:34, estrés 20:35–20:39, hora de Colombia)
**Generador de carga:** PC con Windows en Aguachica, conectada por internet. La latencia de red (~110–130 ms ida y vuelta hasta Render) está incluida en los tiempos.
**Evidencia:** `resultados/carga-2026-12-04_2028/carga.html` y `resultados/estres-2026-12-04_2035/estres.html` (más los CSV).

## 1. Arquitectura probada (100 % en la nube)

| Capa | Servicio | Plan |
| --- | --- | --- |
| Frontend (React 18 + Vite) | Vercel | Hobby (gratis) |
| Backend (Node.js 20 + Express 4) | Render — `https://lab-dental-api.onrender.com` | Free (0,1 CPU, 512 MB, se duerme tras 15 min sin uso) |
| Base de datos (PostgreSQL) | Supabase, vía Session pooler | Free |

## 2. Escenario

- **Usuario simulado:** recepcionista del laboratorio. Inicia sesión una vez y luego trabaja con *think time* de 1 a 3 s.
- **Mix:** ~70 % lecturas (`GET /api/ordenes`, `/api/inventario`, `/api/citas?estado=pendiente`, `/api/inventario/alertas`) y ~30 % escrituras (`POST /api/ordenes`; `POST /api/citas` + `PATCH /api/citas/{id}/estado`, que forman una transacción de negocio de 2 peticiones).
- **Validaciones:** código HTTP esperado (200/201) y cuerpo correcto (lista JSON, orden en `recibido`, cita `confirmada`), para evitar falsos positivos.
- **SLO de la prueba de carga:** con 25 VUs durante 5 min, **p95 < 500 ms y error < 1 %**.

## 3. Prueba de carga (Load) — CUMPLE

Curva: subida de 1 VU/s hasta 25 VUs, sostenida hasta completar 5 min.

| VUs | Peticiones | RPS | p50 | p95 | p99 | Error | ¿Cumple el SLO? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 3 910 | 13,0 | 130 ms | 190 ms | 490 ms | 0,00 % | **Sí** (p95 190 ms < 500 ms) |

Métricas por endpoint:

| Endpoint | Peticiones | RPS | p50 ms | p95 ms | p99 ms | Error |
|---|---|---|---|---|---|---|
| POST /api/auth/login | 25 | 0,1 | 730 | 940 | 1064 | 0,00 % |
| POST /api/citas | 481 | 1,6 | 130 | 160 | 430 | 0,00 % |
| PATCH /api/citas/[id]/estado | 481 | 1,6 | 130 | 180 | 350 | 0,00 % |
| GET /api/citas?estado=pendiente | 640 | 2,1 | 130 | 170 | 460 | 0,00 % |
| GET /api/clientes | 25 | 0,1 | 140 | 200 | 205 | 0,00 % |
| GET /api/inventario | 652 | 2,2 | 130 | 170 | 430 | 0,00 % |
| GET /api/inventario/alertas | 230 | 0,8 | 130 | 280 | 480 | 0,00 % |
| GET /api/ordenes | 884 | 2,9 | 140 | 190 | 430 | 0,00 % |
| POST /api/ordenes | 467 | 1,5 | 140 | 180 | 440 | 0,00 % |
| GET /api/procedimientos | 25 | 0,1 | 130 | 360 | 465 | 0,00 % |
| **TOTAL** | **3 910** | **13,0** | **130** | **190** | **490** | **0,00 %** |

**TPS de negocio:** ~1,6 citas agendadas y confirmadas por segundo (2 peticiones cada una) y ~1,5 órdenes creadas por segundo.

## 4. Prueba de estrés (Stress)

Curva: escalones de 30 s en 10 → 25 → 50 → 75 → 100 VUs (2 VUs nuevos por segundo) y luego baja a 10 VUs para ver la recuperación. Total: 2 781 peticiones, **0 errores**.

| VUs | RPS | p50 | p95 | p99 | Error | Observación |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 7,8 | 130 ms | 240 ms | 340 ms | 0 % | Normal |
| 25 | 12,0 | 140 ms | 2 650 ms | 3 900 ms | 0 % | Picos mientras 15 VUs nuevos inician sesión a la vez |
| 50 | 15,3 | 1 100 ms | 6 200 ms | 7 700 ms | 0 % | **Degradación clara:** el SLO deja de cumplirse |
| 75 | 17,4 | 1 500 ms | 8 300 ms | 8 800 ms | 0 % | El RPS casi no sube: saturación |
| 100 | 15,7 | 1 500 ms | 11 000 ms | 11 356 ms | 0 % | Más usuarios, el mismo RPS y más espera |
| 10 (recuperación) | ~9 | 130 ms | 220 ms | 340 ms | 0 % | Se recupera en ~15 s |

- **Punto de degradación:** entre 25 y 50 VUs. A partir de 50 VUs el p95 pasa de < 250 ms a más de 6 s.
- **Punto de quiebre:** con 100 VUs no hubo errores HTTP (ni 502/503 ni timeouts). El sistema no se cae: **hace cola**. Para el usuario, un p95 de 11 s equivale en la práctica a un servicio caído.
- **Techo de capacidad:** ~15–17 RPS sostenidos. Desde 50 VUs, agregar usuarios ya no aumenta el RPS, solo la latencia (Ley de Little: 100 VUs ÷ (2 s de think time + ~5 s de respuesta) ≈ 14 RPS).
- **Recuperación:** al bajar a 10 VUs, el p95 volvió a ~220 ms en unos 15 s, sin reiniciar nada.

## 5. Cuellos de botella y mejoras

1. **CPU del backend en Render Free (0,1 CPU), el cuello principal.** Node.js atiende todo en un solo hilo, y con una décima de CPU las peticiones hacen fila. Por eso, desde 50 VUs, el RPS se queda plano en ~15–17 mientras la latencia sube, y la base de datos nunca devolvió errores ni bloqueos.
   *Mejora:* plan Starter de Render (CPU completa) o varias instancias detrás del balanceador.
2. **Login con bcrypt (costo 10).** Es el endpoint más lento: 730 ms de p50 en carga y 3,7 s en estrés. bcrypt es lento a propósito, para resistir ataques de fuerza bruta, y con 0,1 CPU varios logins simultáneos bloquean al resto de peticiones. Esto explica el pico del escalón de 25 VUs del estrés (2 VUs nuevos por segundo), que no aparece en la prueba de carga (1 VU por segundo).
   *Mejora:* es un costo de seguridad aceptable. Se mitiga con sesiones largas (JWT de 8 h, ya implementado), limitando los intentos de login y, si hiciera falta, moviendo el hash a un *worker thread*.
3. **Pool de conexiones a PostgreSQL.** `src/db/connection.js` usa el tamaño por defecto de `pg` (10 conexiones). No fue el límite en estas pruebas, porque no hubo errores de conexión, pero lo sería con más CPU.
   *Mejora:* configurar `max` del pool y usar el *Transaction pooler* de Supabase (puerto 6543).
4. **Listados sin paginación.** `GET /api/ordenes` y `GET /api/citas` devuelven todas las filas. Hoy es rápido (p50 130–140 ms), pero crece con los datos.
   *Mejora:* paginar con `LIMIT/OFFSET` y agregar un índice en `ordenes_trabajo(created_at)`.
5. **Arranque en frío de Render Free.** Tras 15 min sin uso, la primera petición tarda 30–60 s. El script despierta la API antes de medir, para que esto no contamine los resultados. Para la demo, hay que abrir `/api/health` 5 minutos antes.

## 6. Conclusión

Con **25 usuarios concurrentes** (la operación normal esperada del laboratorio), el sistema **cumple el objetivo**: p95 = 190 ms, p99 = 490 ms, 0 % de errores y 13 RPS. En estrés, se degrada a partir de **~50 VUs**, con un techo de **~15–17 RPS**, pero **no pierde ninguna petición** y **se recupera solo** al bajar la carga. El cuello de botella principal es la **CPU del plan gratuito de Render**, agravada por el costo de bcrypt en el login. La mejora prioritaria sería un plan con más CPU, que no requiere cambiar código.
