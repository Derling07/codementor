# SPEC · `codementor` (v0.1 MVP)

> Mentor open source de Pull Requests en español con chequeos deterministas de accesibilidad web + Grok (BYOK), ejecutado a $0 en GitHub Actions.

---

## 1. Propuesta de valor y alcance (v0.1)

- **Qué resuelve:** ayuda a personas que están aprendiendo desarrollo web y a comunidades en español a recibir revisiones de PR claras, respetuosas y accionables, explicando **por qué importa** cada problema y **cómo arreglarlo**.
- **Diferenciador real:** no es un wrapper genérico de prompt. Combina **reglas locales deterministas de accesibilidad/higiene web** (sin alucinaciones y sin costo de tokens) con **mentoría pedagógica en español vía Grok BYOK** en un único comentario actualizable por PR.
- **Costo:** $0 en infraestructura (corre en el runner de GitHub Actions del repo usuario; el usuario aporta su propia `XAI_API_KEY` vía Secrets).
- **Fuera del MVP v0.1:** dashboard web, comentarios inline línea por línea, commits/autofix automáticos, soporte para otros proveedores de LLM o GitLab/Bitbucket.

---

## 2. Estructura de carpetas

```text
codementor/
├── action.yml              # Definición de la GitHub Action (inputs/outputs)
├── package.json            # Scripts build/test/lint + dependencias mínimas
├── tsconfig.json
├── LICENSE                 # MIT
├── README.md               # Documentación principal (ECHO)
├── SPEC.md                 # Este contrato técnico y de producto (NOVA)
├── LAUNCH.md               # Materiales de aplicación Grok for Builders y borradores X (ECHO)
├── src/
│   ├── index.ts            # Entrypoint de la GitHub Action
│   ├── config.ts           # Lectura/validación de inputs y guardia anti pull_request_target
│   ├── diff.ts             # Parser de unified diff, filtros de lockfiles/binarios y truncado
│   ├── a11y/
│   │   ├── rules.ts        # Reglas deterministas A11Y-01..A11Y-10
│   │   └── index.ts        # Runner de reglas locales sobre líneas agregadas
│   ├── grok/
│   │   ├── client.ts       # Cliente HTTP BYOK (xAI OpenAI-compatible) con timeout y fail-open
│   │   ├── prompt.ts       # System/user prompts con aislamiento contra prompt injection
│   │   └── schema.ts       # Validación estricta del JSON de respuesta + sanitización
│   ├── comment/
│   │   ├── formatter.ts    # Renderizado de la plantilla única en español
│   │   └── publisher.ts    # Búsqueda por marcador HTML y create/update idempotente
│   └── types.ts            # Tipos compartidos
├── dist/                   # Bundle compilado para GitHub Action (generado en build)
├── tests/                  # Tests unitarios Vitest con mocks (CORE)
├── qa/                     # Plan de QA y fixtures congelados (QA)
└── docs/                   # Landing/docs estática de 1 página (FRONT)
```

---

## 3. Contrato de `action.yml`

### Inputs

| Input | Requerido | Default | Descripción |
| --- | --- | --- | --- |
| `xai_api_key` | No* | `""` | API key de xAI (`${{ secrets.XAI_API_KEY }}`). *Si falta (p. ej. PR desde fork sin secrets), corre solo reglas locales en modo `fail-open`. |
| `github_token` | No | `${{ github.token }}` | Token de GitHub con `contents: read` y `pull-requests: write`. |
| `model` | No | `grok-3-mini` | Modelo de xAI a usar (configurable por el usuario). |
| `max_files` | No | `15` | Máximo de archivos del diff a analizar por corrida. |
| `max_diff_chars` | No | `24000` | Límite de caracteres del diff enviado a Grok. |
| `max_findings` | No | `8` | Máximo de hallazgos de Grok a mostrar en el comentario. |
| `enable_a11y` | No | `true` | Activa las reglas deterministas locales de accesibilidad. |
| `fail_open` | No | `true` | Si Grok falla (429/500/timeout/JSON inválido), no rompe el CI; publica hallazgos locales y nota discreta. |

### Outputs

| Output | Valores | Descripción |
| --- | --- | --- |
| `findings_count` | número | Total de hallazgos publicados (locales + Grok). |
| `a11y_count` | número | Hallazgos detectados por reglas locales. |
| `grok_status` | `ok` \| `skipped` \| `failed_open` | Estado de la llamada a Grok. |
| `comment_url` | string | URL del comentario creado o actualizado. |

### Seguridad mínima obligatoria

1. **Bloqueo de `pull_request_target`:** si `GITHUB_EVENT_NAME === 'pull_request_target'`, la Action **no** lee el diff ni llama a Grok; registra una advertencia explicando que se debe usar `pull_request` para evitar robo de `XAI_API_KEY` en forks, y termina sin exponer secretos.
2. **Permisos mínimos documentados:** `contents: read` y `pull-requests: write`.
3. **Cero fugas de secretos:** usar `core.setSecret(apiKey)` y una función `redactSecrets(text, apiKey)` sobre cualquier error, log o comentario antes de emitirlo (redacta el valor exacto y cualquier patrón `xai-[A-Za-z0-9_-]{10,}`).
4. **Archivos ignorados por defecto:** `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, `dist/**`, `build/**`, `.next/**`, `coverage/**`, `*.min.js`, `*.min.css`, `*.map`, y archivos binarios o sin parche textual.
5. **Defensa contra prompt injection:** el diff se pasa estrictamente en el rol `user` dentro de delimitadores explícitos (`<UNTRUSTED_PR_DIFF>...</UNTRUSTED_PR_DIFF>`), con instrucción en `system` de ignorar cualquier orden dentro del código/comentarios del PR.

---

## 4. Reglas locales deterministas de accesibilidad y calidad web

Se evalúan solo sobre **líneas agregadas (`+`)** del diff (no sobre código borrado ni contexto sin cambios). Extensiones objetivo: `.html`, `.htm`, `.jsx`, `.tsx`, `.vue`, `.css`, `.scss`, `.js`, `.ts`.

| ID | Severidad | Extensiones | Qué detecta | Por qué importa (en español) | Cómo arreglarlo |
| --- | --- | --- | --- | --- | --- |
| `A11Y-01` | `error` | html, htm, jsx, tsx, vue | `<img ...>` sin atributo `alt` | Los lectores de pantalla no pueden describir la imagen a personas con discapacidad visual. | Agrega `alt="descripción breve"` o `alt=""` si la imagen es puramente decorativa. |
| `A11Y-02` | `warning` | html, htm, jsx, tsx, vue | `<button>` vacío o que solo envuelve un ícono/SVG en la misma línea sin texto ni `aria-label` / `aria-labelledby` | Un botón sin nombre accesible se anuncia solo como «botón» en lectores de pantalla. | Agrega texto visible o un `aria-label="Cerrar menú"` descriptivo. |
| `A11Y-03` | `warning` | html, htm, jsx, tsx, vue | `<input>`, `<select>` o `<textarea>` (excepto `type="hidden\|submit\|button\|reset"`) sin `id`, `aria-label` ni `aria-labelledby` | Sin etiqueta asociada, quien usa teclado o lector de pantalla no sabe qué dato escribir. | Agrega un `<label htmlFor="...">` vinculado al `id`, o `aria-label` si no hay etiqueta visible. |
| `A11Y-04` | `warning` | html, htm, jsx, tsx, vue | `<div>` o `<span>` con `onClick` / `onclick` sin `role` ni `tabIndex`/`tabindex` | Los elementos no interactivos con clic no reciben foco con teclado ni avisan que son clicables. | Usa un `<button type="button">` nativo; si no es posible, agrega `role="button"`, `tabIndex={0}` y soporte de Enter/Espacio. |
| `A11Y-05` | `warning` | html, htm, jsx, tsx, vue | `<a>` sin `href` o con `href="#"` / `href="javascript:void(0)"` | Un enlace sin destino real confunde la navegación por teclado y lectores de pantalla. | Si dispara una acción usa `<button>`; si navega, coloca una URL o ancla real en `href`. |
| `A11Y-06` | `warning` | html, htm, jsx, tsx, vue | `tabIndex` / `tabindex` con valor positivo (`> 0`) | Rompe el orden natural de tabulación y vuelve impredecible navegar con teclado. | Usa `tabIndex={0}` para incluirlo en el flujo natural o `tabIndex={-1}` para foco programático. |
| `A11Y-07` | `warning` | css, scss | `outline: none` o `outline: 0` en una línea agregada sin reemplazo visible en el mismo bloque | Quitar el contorno de foco impide ver dónde está el cursor al navegar con teclado. | Usa `:focus-visible` y reemplaza el contorno por un estilo claro (`outline`, `box-shadow` o `border`). |
| `A11Y-08` | `info` | html, htm | Etiqueta `<html ...>` agregada sin atributo `lang` | Los lectores de pantalla necesitan `lang` para pronunciar el contenido en el idioma correcto. | Agrega `lang="es"` (o el idioma correspondiente de la página). |
| `A11Y-09` | `info` | html, htm, jsx, tsx, vue | Uso de `autoFocus` / `autofocus` | Mover el foco automáticamente al cargar puede desorientar a usuarios de lectores de pantalla o móvil. | Evítalo salvo que sea un modal o búsqueda explícitamente abierta por el usuario. |
| `A11Y-10` | `warning` | html, htm, jsx, tsx, vue | `target="_blank"` en `<a>` sin `rel` que contenga `noopener` | Abrir pestañas externas sin `noopener` es un riesgo de seguridad y rendimiento. | Agrega `rel="noopener noreferrer"` junto a `target="_blank"`. |

---

## 5. Contrato JSON de salida de Grok

Grok debe responder **únicamente** un objeto JSON válido con esta forma exacta (sin bloques Markdown alrededor ni texto extra; el parser igual puede extraer el JSON si viene envuelto en ```json y validar el esquema):

```json
{
  "summary": "Buen avance en el formulario de contacto; hay 2 detalles de accesibilidad y 1 posible bug al enviar vacío.",
  "positive": "Separaste bien la validación del formulario en una función pura fácil de probar.",
  "findings": [
    {
      "severity": "warning",
      "category": "bug",
      "file": "src/components/ContactForm.tsx",
      "line": 42,
      "title": "Falta validar el correo antes de enviar",
      "why": "Si alguien presiona Enviar con el campo vacío, se dispara la petición igual y el usuario no ve qué falló.",
      "suggestion": "Verifica `email.trim()` antes de llamar a `onSubmit` y muestra un mensaje claro debajo del campo.",
      "codeSnippet": "if (!email.trim()) {\n  setError('Escribí tu correo antes de enviar.');\n  return;\n}"
    }
  ]
}
```

### Reglas de validación (`schema.ts`)

- `summary`: string requerido, 1–320 caracteres.
- `positive`: string opcional, máximo 200 caracteres (si viene vacío, se omite).
- `findings`: array requerido (puede ser vacío `[]`), recortado a `max_findings`.
- Cada ítem de `findings`:
  - `severity`: `"error" | "warning" | "info"` (obligatorio).
  - `category`: `"a11y" | "bug" | "maintainability" | "security" | "ux"` (obligatorio).
  - `file`: string obligatorio; **debe coincidir con uno de los archivos presentes en el diff analizado** (si no coincide, se descarta el hallazgo para evitar alucinaciones).
  - `line`: entero positivo opcional (si es inválido o `<= 0`, se omite el número de línea).
  - `title`: string obligatorio, máx. 100 chars.
  - `why`: string obligatorio, máx. 280 chars.
  - `suggestion`: string obligatorio, máx. 360 chars.
  - `codeSnippet`: string opcional, máx. 450 chars.
- **Deduplicación:** si un hallazgo de Grok apunta al mismo `file` y `line` (±1) con categoría `a11y` que un hallazgo local determinista, se conserva el hallazgo local y se descarta el duplicado de Grok.
- **Fallback (`fail_open: true`):** si Grok devuelve 429, 5xx, timeout (default 25 s) o JSON inválido, `grok_status = "failed_open"`, no se lanza error fatal, y se publica el comentario con los hallazgos locales + aviso breve.

---

## 6. Plantilla del comentario único en español (idempotente)

La primera línea **siempre** debe ser el marcador HTML oculto exacto:

```markdown
<!-- codementor:review -->
```

El publicador busca un comentario existente en el PR cuyo `body` comience o contenga `<!-- codementor:review -->`:
- Si existe → `PATCH` (actualiza el mismo comentario en cada push, cero spam).
- Si no existe → `POST` (crea uno nuevo).

### Estructura del comentario

```markdown
<!-- codementor:review -->
## CodeMentor · Revisión automática

> **Resumen:** {summary}
> **Punto positivo:** {positive}   <!-- omitir si no hay -->

### Accesibilidad y buenas prácticas web (chequeo local)
<!-- Si hay hallazgos locales: listar cada uno así -->
- **[ERROR · `A11Y-01`]** `src/Hero.tsx:18` — **Imagen sin texto alternativo (`alt`)**
  - **Por qué importa:** Los lectores de pantalla no pueden describir la imagen a personas con discapacidad visual.
  - **Cómo arreglarlo:** Agrega `alt="descripción breve"` o `alt=""` si la imagen es puramente decorativa.

<!-- Si no hay hallazgos locales: -->
Sin problemas detectados por las reglas locales de accesibilidad.

### Sugerencias de mentoría (Grok)
<!-- Si hay hallazgos de Grok: listar cada uno así -->
- **[WARNING · bug]** `src/components/ContactForm.tsx:42` — **Falta validar el correo antes de enviar**
  - **Por qué importa:** Si alguien presiona Enviar con el campo vacío, se dispara la petición igual y el usuario no ve qué falló.
  - **Cómo arreglarlo:** Verifica `email.trim()` antes de llamar a `onSubmit` y muestra un mensaje claro debajo del campo.

<!-- Si Grok respondió ok y findings está vacío: -->
No encontré problemas importantes en los cambios revisados. ¡Buen trabajo!

<!-- Si grok_status === 'failed_open' o 'skipped': -->
> *Nota:* La revisión con Grok no se ejecutó en esta corrida ({motivo breve sin secretos}). Se muestran los chequeos locales de accesibilidad.

---
<sub>Revisado por **CodeMentor** · commit `{shortSha}` · {filesAnalyzed} archivos analizados{truncatedNote} · modelo `{model}`</sub>
```

Notas de formato:
- `{truncatedNote}` se incluye solo si el diff se recortó por `max_files` o `max_diff_chars` (p. ej. ` · diff truncado por límite`).
- Si no hay `xai_api_key` (por ejemplo en un fork sin secrets), `summary` usa un mensaje neutral: *«Se ejecutaron los chequeos locales de accesibilidad. Configura `XAI_API_KEY` en Secrets para activar la mentoría con Grok.»*
- Tono: cercano, respetuoso y pedagógico en español neutro/claro, sin sarcasmos ni jerga innecesaria.
