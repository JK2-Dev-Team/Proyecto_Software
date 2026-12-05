# Pruebas de carga y estrés — Sustentación final (Semana 18)

Esta carpeta cubre el punto 3 de la guía de sustentación (30 % de la nota): script realista con **Locust**, dos corridas obligatorias (**carga** y **estrés**), métricas **VUs, RPS, p50/p95/p99 y % de error**, y reportes HTML/CSV para proyectar.

| Archivo | Para qué sirve |
| --- | --- |
| `locustfile.py` | El escenario: recepcionistas que leen el tablero de órdenes, el inventario, la agenda y las alertas (GET) y crean órdenes y agendan y confirman citas (POST/PATCH). Tiene ramp-up gradual, think time de 1 a 3 s y valida el código HTTP y el cuerpo de cada respuesta. |
| `ejecutar-pruebas.ps1` | Lo corre todo en Windows: instala Locust la primera vez, pide la contraseña oculta, despierta Render, ejecuta y guarda los reportes en `resultados\`. |
| `resumir_resultados.py` | Convierte los CSV de Locust en tablas listas para las diapositivas (por endpoint y por escalón de VUs). |
| `limpiar-datos-carga.sql` | Borra de Supabase solo los registros que crearon las pruebas (marcados `[CARGA]`). |
| `INFORME-RESULTADOS.md` | Plantilla del informe: llénala con tus números reales. |
| `../backend/scripts/seed-demo.js` | Precarga datos de demostración (clientes, insumos, recetas, órdenes en todas las etapas, citas y una alerta de stock bajo) y crea el usuario de carga. |

## El escenario

| Tarea | Método y ruta | Peso | Qué valida |
| --- | --- | --- | --- |
| Tablero de órdenes | `GET /api/ordenes` | 4 | 200 y lista JSON |
| Inventario | `GET /api/inventario` | 3 | 200 y lista JSON |
| Agenda | `GET /api/citas?estado=pendiente` | 3 | 200 y lista JSON |
| Alertas de stock | `GET /api/inventario/alertas` | 1 | 200 y lista JSON |
| Crear orden de trabajo | `POST /api/ordenes` | 2 | 201 y estado `recibido` |
| Agendar y confirmar cita | `POST /api/citas` + `PATCH /api/citas/{id}/estado` | 2 | 201, luego 200 y estado `confirmada` |

Cada usuario virtual inicia sesión una sola vez al empezar (`POST /api/auth/login`), como una persona real, y luego espera entre 1 y 3 s entre acciones. Las lecturas son cerca del 70 % del tráfico y las escrituras el 30 %.

| Corrida | Curva | Objetivo |
| --- | --- | --- |
| **Carga** (`-Escenario carga`) | Sube 1 VU por segundo hasta 25 VUs y los mantiene; 5 min en total | p95 < 500 ms y error < 1 %. El script imprime CUMPLE o NO CUMPLE. |
| **Estrés** (`-Escenario estres`) | Escalones de 60 s: 10, 25, 50, 75 y 100 VUs; al final baja a 10 VUs | Ver en qué escalón se dispara el p95 o aparecen errores, y si el sistema se recupera al bajar. |

Las órdenes de prueba se quedan en `recibido`, así que **las pruebas nunca descuentan inventario**. Las citas de prueba se crean en fechas de 2030 en adelante para no chocar con citas reales.

---

## Paso a paso en Windows (PowerShell)

### 0. Requisitos (una sola vez)

1. **Python 3.10 o superior.** Comprueba si ya lo tienes:
   ```powershell
   python --version
   ```
   Si sale un error o abre la Microsoft Store, instálalo y luego **cierra y vuelve a abrir PowerShell**:
   ```powershell
   winget install -e --id Python.Python.3.12
   ```
2. **Permitir scripts en esta ventana de PowerShell** (solo afecta a la ventana abierta, no cambia nada del sistema):
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   ```
3. Ten a mano la **URL pública de tu backend en Render** (por ejemplo `https://lab-dental-api.onrender.com`). Pruébala en el navegador agregando `/api/health`: debe responder `{"status":"ok"}`.

### 1. Precargar los datos de demostración y crear el usuario de carga

Esto escribe en la base de datos que tenga tu `backend\.env` (Supabase). Usa los mismos servicios de la API, no duplica nada si lo corres dos veces y no modifica tus datos reales ni las recetas que ya hayas configurado.

```powershell
cd C:\proyectos\Proyecto_Software\backend
npm install
# Elige una contraseña para el usuario de carga (mínimo 8 caracteres). Se pide oculta:
$s = Read-Host "Contraseña para carga@labdental.test" -AsSecureString
$env:CARGA_PASSWORD = [System.Net.NetworkCredential]::new('', $s).Password
node scripts/seed-demo.js
```

Debes ver algo como:

```
Clientes de demostración: 6
Insumos: 6 nuevos, 0 ya existían
Recetas nuevas: 4 (las que ya tenían receta no se tocaron)
Órdenes de demostración creadas: 8
Citas de demostración creadas: 8
Usuario de carga creado: carga@labdental.test (rol recepcionista)
Listo. Datos de demostración cargados.
```

> Si tu `.env` local apunta a una base distinta a la de producción, corre este paso con la `DATABASE_URL` de Supabase de producción (ponla en el `.env`, nunca en el código ni en GitHub).

### 2. Prueba de carga (Load Test)

En la **misma ventana** de PowerShell (así reutiliza la contraseña que escribiste):

```powershell
cd C:\proyectos\Proyecto_Software\pruebas-carga
.\ejecutar-pruebas.ps1 -Escenario carga -Url https://TU-BACKEND.onrender.com
```

La primera vez tarda un poco más porque crea `.venv` e instala Locust. Dura unos 5 minutos. Al final verás:

```
================ RESUMEN ================
Escenario: carga   VUs máximos: 25
Peticiones: ...   Fallidas: ...
RPS promedio: ...
Latencia p50: ... ms   p95: ... ms   p99: ... ms
Tasa de error: ... %
SLO (p95 < 500 ms y error < 1 %): CUMPLE
=========================================
```

y se abre el reporte HTML. Todo queda en `resultados\carga-AAAA-MM-DD_HHMM\`.

### 3. Prueba de estrés (Stress Test)

```powershell
.\ejecutar-pruebas.ps1 -Escenario estres -Url https://TU-BACKEND.onrender.com -MaxVus 100
```

Dura unos 7 minutos (6 escalones de 60 s más la recuperación). En el resumen mira la tabla **por escalón de VUs**: el escalón en el que el p95 se dispara o aparece error es tu **punto de degradación**.

> **Uso responsable (lo pide la guía):** Render Free y Supabase Free tienen límites. No subas de 100 VUs sin necesidad, no repitas el estrés muchas veces y **no lo corras justo antes de tu turno**. Si en 50 VUs ya ves errores 502/503 o timeouts, ese ya es tu punto de quiebre: detén con `Ctrl + C` y documéntalo.

Opciones útiles:

| Opción | Ejemplo | Qué hace |
| --- | --- | --- |
| `-Vus` | `-Vus 30` | VUs de la prueba de carga (por defecto 25) |
| `-DuracionSeg` | `-DuracionSeg 120` | Duración de la carga (para una corrida corta en vivo) |
| `-MaxVus` | `-MaxVus 60` | Tope del estrés |
| `-EscalonSeg` | `-EscalonSeg 30` | Duración de cada escalón del estrés |
| `-Interfaz` | | Abre el panel web de Locust en `http://localhost:8089` con gráficas en vivo |

**Corrida corta en vivo durante la sustentación (opcional recomendado):**

```powershell
.\ejecutar-pruebas.ps1 -Escenario carga -Url https://TU-BACKEND.onrender.com -Vus 15 -DuracionSeg 60 -Interfaz
```

Abre `http://localhost:8089`, pulsa **Start** y muestra la pestaña **Charts** (RPS, tiempos de respuesta y usuarios).

### 4. Limpiar los datos de las pruebas

Las pruebas crean órdenes y citas marcadas con `[CARGA]`. Para que no aparezcan en la demo:

1. Abre Supabase, entra a tu proyecto y ve a **SQL Editor > New query**.
2. Pega todo el contenido de `limpiar-datos-carga.sql` y pulsa **Run**.
3. La última consulta debe mostrar `0` y `0`.

Solo se borran órdenes en `recibido` creadas por el usuario de carga con la marca `[CARGA]`, y sus citas. Tus datos reales y los de demostración `[DEMO]` no se tocan.

### 5. Llenar el informe

Copia los números de `resultados\...\carga_resumen.md` y `resultados\...\estres_resumen.md` en `INFORME-RESULTADOS.md`, toma capturas del reporte HTML (pestañas **Statistics** y **Charts**) y escribe el análisis del cuello de botella.

---

## Checklist del día de la sustentación

- [ ] 5 minutos antes: abre `https://TU-BACKEND.onrender.com/api/health` para despertar Render (o corre el paso 3 del script).
- [ ] La URL de Vercel abierta, **sesión iniciada** y en el tablero de órdenes (los datos `[DEMO]` ya cargados).
- [ ] Sin errores de CORS: `CORS_ORIGIN` en Render debe ser exactamente la URL de Vercel (sin `/` final).
- [ ] Datos de prueba de carga limpiados (paso 4).
- [ ] Diapositivas (máx. 5) con la arquitectura (Vercel + Render + Supabase) y la tabla de métricas.
- [ ] Reportes HTML de carga y estrés abiertos en otra pestaña, y `locustfile.py` listo para mostrar.
