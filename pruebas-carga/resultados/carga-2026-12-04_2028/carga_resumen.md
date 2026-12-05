## Métricas por endpoint

| Endpoint | Peticiones | RPS | p50 ms | p95 ms | p99 ms | Error |
|---|---|---|---|---|---|---|
| POST /api/auth/login | 25 | 0.1 | 730 | 940 | 1064 | 0.00 % |
| POST /api/citas | 481 | 1.6 | 130 | 160 | 430 | 0.00 % |
| PATCH /api/citas/[id]/estado | 481 | 1.6 | 130 | 180 | 350 | 0.00 % |
| GET /api/citas?estado=pendiente | 640 | 2.1 | 130 | 170 | 460 | 0.00 % |
| GET /api/clientes | 25 | 0.1 | 140 | 200 | 205 | 0.00 % |
| GET /api/inventario | 652 | 2.2 | 130 | 170 | 430 | 0.00 % |
| GET /api/inventario/alertas | 230 | 0.8 | 130 | 280 | 480 | 0.00 % |
| GET /api/ordenes | 884 | 2.9 | 140 | 190 | 430 | 0.00 % |
| POST /api/ordenes | 467 | 1.5 | 140 | 180 | 440 | 0.00 % |
| GET /api/procedimientos | 25 | 0.1 | 130 | 360 | 465 | 0.00 % |
| **TOTAL** | 3910 | 13.0 | 130 | 190 | 490 | 0.00 % |

## Métricas por escalón de VUs (aprox., ventanas de pocos segundos)

| VUs | RPS | p50 ms | p95 ms | p99 ms | Error |
|---|---|---|---|---|---|
| 25 | 13.3 | 130 | 160 | 190 | 0.00 % |
