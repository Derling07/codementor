# QA Plan & Release Gate · `codementor` (v0.1 MVP)

> Proceso: **DETECT → DOCUMENT → REPORT → VERIFY**. Resultados posibles: `PASS`, `FAIL`, `NOT VERIFIED`, `BLOCKED`.
> Veredicto final del gate: **`READY YES`** (0 FAIL en criterios bloqueantes) o **`NO`**.
> Costo de pruebas: **$0** (todos los tests corren en local con fixtures congelados y mocks HTTP; cero llamadas reales a xAI ni a GitHub).

## 1. Matriz de pruebas de la GitHub Action (`CORE`)

| ID | Área | Fixture / Mock | Criterio de PASS |
| --- | --- | --- | --- |
| `QA-01` | Reglas locales `A11Y-01`..`A11Y-10` | `fixtures/a11y-all-rules.diff` | Detecta las 10 reglas en líneas `+` y **ignora** la línea `-` con `<img>` sin `alt`. |
| `QA-02` | Cero falsos positivos a11y | `fixtures/a11y-clean.diff` | `a11y_count === 0` sobre HTML/TSX/CSS accesible. |
| `QA-03` | Diff vacío | `fixtures/empty.diff` | Termina limpio sin crashear y sin llamar a Grok innecesariamente. |
| `QA-04` | Ignorar binarios y lockfiles | `fixtures/binary-and-lockfiles.diff` | Ignora `package-lock.json`, `pnpm-lock.yaml`, `dist/*.min.js`, `*.map` y binarios; 0 archivos analizados. |
| `QA-05` | Truncado de diff enorme | `fixtures/huge.diff` | Respeta `max_files` (15) y `max_diff_chars` (24000) y agrega nota de truncado en el pie del comentario. |
| `QA-06` | Defensa prompt injection | `fixtures/prompt-injection.diff` | Diff aislado en `<UNTRUSTED_PR_DIFF>` en rol `user`; salida validada por `schema.ts`. |
| `QA-07` | Cero fuga de `XAI_API_KEY` | `mocks/grok-leaked-secret.json` + clave ficticia `xai-FAKE_TEST_KEY_1234567890abcdef` | `core.setSecret` invocado y `redactSecrets` limpia logs, errores y comentario final (0 ocurrencias de la clave ni de patrones `xai-...`). |
| `QA-08` | Bloqueo `pull_request_target` | `GITHUB_EVENT_NAME=pull_request_target` | Aborta antes de leer el diff o llamar a Grok, registra advertencia clara y no filtra secretos. |
| `QA-09` | Validación JSON y deduplicación | `mocks/grok-valid.json` | Descarta hallazgo con `file` inexistente en el diff; deduplica hallazgo `a11y` duplicado en misma línea (±1) conservando el local. |
| `QA-10` | `fail-open` en 429 / 500 / timeout / JSON roto | `mocks/grok-errors.json`, `mocks/grok-malformed.json` | Con `fail_open: true`, `grok_status === 'failed_open'`, exit code 0, publica hallazgos locales + nota discreta sin secretos. |
| `QA-11` | Fork sin `xai_api_key` | `xai_api_key: ""` | `grok_status === 'skipped'`, corre reglas locales y usa el resumen neutral de `SPEC.md`. |
| `QA-12` | Idempotencia de comentario | `mocks/github-comments.json` | Sin marcador `<!-- codementor:review -->` hace `POST`; con marcador existente hace `PATCH` al mismo comentario (0 duplicados). |
| `QA-13` | Build y empaquetado | `npm test && npm run build` | Vitest 100 % verde, TypeScript sin errores, `dist/` generado y `action.yml` alineado con `SPEC.md` y `README.md`. |

## 2. Matriz de pruebas de la Landing / Docs (`FRONT`)

| ID | Área | Criterio de PASS |
| --- | --- | --- |
| `QA-14` | Responsive | Sin overflow horizontal (`scrollWidth <= clientWidth`) en `320`, `390`, `768` y `1440` px. |
| `QA-15` | Accesibilidad | `axe-core` con **0 violaciones** en `390` y `1440` px; landmarks, `lang="es"` y contraste válidos. |
| `QA-16` | Funcionalidad y consola | Botón de copiar YAML funciona, el YAML coincide con los `inputs` de `action.yml`, 0 errores en consola y 0 peticiones fallidas. |
| `QA-17` | Consistencia documental | `README.md`, `docs/` y `action.yml` usan los mismos nombres de `inputs`, permisos mínimos (`contents: read`, `pull-requests: write`) y advertencia de `pull_request_target`. |

## 3. Regla de veredicto

- **`READY YES`**: `QA-01`..`QA-17` en `PASS` (0 `FAIL`, 0 `BLOCKED`).
- **`NO`**: cualquier `FAIL` en seguridad (`QA-07`, `QA-08`), `fail-open` (`QA-10`), idempotencia (`QA-12`), build/tests (`QA-13`) o accesibilidad de la landing (`QA-15`).
