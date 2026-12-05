"""
Resume una corrida de Locust en una tabla lista para las diapositivas.

Uso:  python resumir_resultados.py resultados\\estres-2026-12-04_1830\\estres

(el argumento es el prefijo de los CSV que genera Locust con --csv; el script ejecutar-pruebas.ps1
 lo llama solo al terminar).

Imprime y guarda en <prefijo>_resumen.md:
  1. Métricas por endpoint (peticiones, RPS, p50, p95, p99, % error).
  2. Para el estrés: métricas por escalón de VUs, para ubicar el punto de degradación.
"""
import csv
import statistics
import sys
from pathlib import Path


def num(valor):
    try:
        return float(valor)
    except (TypeError, ValueError):
        return 0.0


def tabla(encabezados, filas):
    lineas = ["| " + " | ".join(encabezados) + " |", "|" + "---|" * len(encabezados)]
    lineas += ["| " + " | ".join(str(c) for c in f) + " |" for f in filas]
    return "\n".join(lineas)


def por_endpoint(prefijo):
    filas = []
    with open(f"{prefijo}_stats.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            total = num(r["Request Count"])
            fallos = num(r["Failure Count"])
            filas.append([
                f"{r['Type']} {r['Name']}".strip() if r["Name"] != "Aggregated" else "**TOTAL**",
                int(total),
                f"{num(r['Requests/s']):.1f}",
                f"{num(r['50%']):.0f}",
                f"{num(r['95%']):.0f}",
                f"{num(r['99%']):.0f}",
                f"{(100 * fallos / total) if total else 0:.2f} %",
            ])
    return tabla(["Endpoint", "Peticiones", "RPS", "p50 ms", "p95 ms", "p99 ms", "Error"], filas)


def por_escalon(prefijo):
    """Agrupa el historial (una fila cada pocos segundos) por número de VUs activos."""
    ruta = Path(f"{prefijo}_stats_history.csv")
    if not ruta.exists():
        return None
    grupos = {}
    with open(ruta, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Name") != "Aggregated":
                continue
            vus = int(num(r["User Count"]))
            if vus == 0:
                continue
            grupos.setdefault(vus, []).append(r)

    filas = []
    for vus, rs in sorted(grupos.items(), key=lambda x: x[0]):
        if len(rs) < 3:  # momentos de transición entre escalones
            continue
        rps = statistics.mean(num(r["Requests/s"]) for r in rs)
        fps = statistics.mean(num(r["Failures/s"]) for r in rs)
        filas.append([
            vus,
            f"{rps:.1f}",
            f"{statistics.median(num(r['50%']) for r in rs):.0f}",
            f"{statistics.median(num(r['95%']) for r in rs):.0f}",
            f"{statistics.median(num(r['99%']) for r in rs):.0f}",
            f"{(100 * fps / rps) if rps else 0:.2f} %",
        ])
    if not filas:
        return None
    return tabla(["VUs", "RPS", "p50 ms", "p95 ms", "p99 ms", "Error"], filas)


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    prefijo = sys.argv[1]
    partes = ["## Métricas por endpoint", "", por_endpoint(prefijo)]
    escalones = por_escalon(prefijo)
    if escalones:
        partes += [
            "",
            "## Métricas por escalón de VUs (aprox., ventanas de pocos segundos)",
            "",
            escalones,
        ]
    texto = "\n".join(partes) + "\n"
    print(texto)
    Path(f"{prefijo}_resumen.md").write_text(texto, encoding="utf-8")
    print(f"Resumen guardado en {prefijo}_resumen.md")


if __name__ == "__main__":
    main()
