## Métricas por endpoint

| Endpoint | Peticiones | RPS | p50 ms | p95 ms | p99 ms | Error |
|---|---|---|---|---|---|---|
| POST /api/auth/login | 100 | 0.6 | 3700 | 11000 | 12000 | 0.00 % |
| POST /api/citas | 300 | 1.7 | 290 | 9000 | 11000 | 0.00 % |
| PATCH /api/citas/[id]/estado | 298 | 1.6 | 290 | 4600 | 8300 | 0.00 % |
| GET /api/citas?estado=pendiente | 440 | 2.4 | 290 | 7400 | 9700 | 0.00 % |
| GET /api/clientes | 100 | 0.6 | 600 | 10000 | 10690 | 0.00 % |
| GET /api/inventario | 428 | 2.4 | 290 | 7800 | 9300 | 0.00 % |
| GET /api/inventario/alertas | 133 | 0.7 | 270 | 8800 | 10581 | 0.00 % |
| GET /api/ordenes | 596 | 3.3 | 370 | 8000 | 9500 | 0.00 % |
| POST /api/ordenes | 286 | 1.6 | 520 | 8100 | 10000 | 0.00 % |
| GET /api/procedimientos | 100 | 0.6 | 500 | 7700 | 10800 | 0.00 % |
| **TOTAL** | 2781 | 15.4 | 370 | 8000 | 11000 | 0.00 % |

## Métricas por escalón de VUs (aprox., ventanas de pocos segundos)

| VUs | RPS | p50 ms | p95 ms | p99 ms | Error |
|---|---|---|---|---|---|
| 10 | 7.8 | 130 | 240 | 340 | 0.00 % |
| 25 | 12.0 | 140 | 2650 | 3900 | 0.00 % |
| 50 | 15.3 | 1100 | 6200 | 7700 | 0.00 % |
| 75 | 17.4 | 1500 | 8300 | 8800 | 0.00 % |
| 100 | 15.7 | 1500 | 11000 | 11356 | 0.00 % |
