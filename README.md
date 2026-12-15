# CodeMentor

GitHub Action open source que revisa Pull Requests en **español claro** para desarrolladores que están aprendiendo y comunidades tech. Combina **10 reglas locales determinísticas de accesibilidad y calidad web** (`A11Y-01` a `A11Y-10`) con explicaciones pedagógicas generadas con **Grok (BYOK)**, sin servidores externos y a costo $0 de infraestructura.

---

## ¿Qué problema resuelve?

Muchos revisores de PR con IA están pensados para equipos senior en inglés y dejan comentarios secos o genéricos. **CodeMentor** actúa como un mentor en cada Pull Request:

- Detecta fallos frecuentes de accesibilidad y buenas prácticas web en líneas agregadas (`HTML`, `JSX`, `TSX`, `Vue`, `CSS`, `SCSS`, `JS`, `TS`) sin gastar tokens ni depender del modelo.
- Usa la API de Grok (con tu propia API key) para explicar **por qué importa** cada hallazgo y **cómo arreglarlo**, en español directo y constructivo.
- Publica **un único comentario por PR** identificado con `<!-- codementor:review -->` y lo actualiza en cada push nuevo (sin llenar el hilo de spam).

## ¿Cómo funciona?

1. **Lectura del diff:** al abrir o actualizar un PR (`pull_request`), la Action lee los cambios ignorando lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`), carpetas de build (`dist/`, `build/`, `.next/`, `coverage/`), minificados y binarios.
2. **Chequeos locales (`A11Y-01`–`A11Y-10`):** evalúa 10 reglas determinísticas sobre líneas agregadas:
   - `A11Y-01`: `<img>` sin atributo `alt`
   - `A11Y-02`: `<button>` vacío o solo con ícono sin texto ni `aria-label`
   - `A11Y-03`: `<input>`, `<select>` o `<textarea>` sin `id`, `aria-label` ni `aria-labelledby`
   - `A11Y-04`: `<div>` o `<span>` con `onClick` sin `role` ni `tabIndex`
   - `A11Y-05`: `<a>` sin `href` válido (`#` o `javascript:void(0)`)
   - `A11Y-06`: `tabIndex` positivo (`> 0`)
   - `A11Y-07`: `outline: none` / `outline: 0` en CSS/SCSS
   - `A11Y-08`: `<html>` sin atributo `lang`
   - `A11Y-09`: uso de `autoFocus`
   - `A11Y-10`: `target="_blank"` sin `rel="noopener"`
3. **Mentoría con Grok (BYOK):** envía el diff acotado y los hallazgos locales a xAI (modelo por defecto `grok-3-mini`), exige salida JSON validada por esquema y deduplica hallazgos.
4. **Comentario único e idempotente (`fail-open`):** crea o actualiza el comentario en el PR. Si falta `XAI_API_KEY` (por ejemplo en PRs de forks) o si xAI devuelve `429`, `500` o timeout, publica los hallazgos locales con una nota discreta y **no rompe tu CI**.

## Instalación rápida (3 pasos)

### 1. Agregá tu API key de xAI en GitHub Secrets
En tu repositorio: **Settings → Secrets and variables → Actions → New repository secret**
- Name: `XAI_API_KEY`
- Value: tu clave personal de la API de xAI (BYOK: nunca sale de tu workflow).

### 2. Creá `.github/workflows/codementor.yml`

```yaml
name: CodeMentor

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - name: Revisar PR con CodeMentor
        uses: Derling07/codementor@v0.1.0
        with:
          xai_api_key: ${{ secrets.XAI_API_KEY }}
          github_token: ${{ github.token }}
```

### 3. Abrí un Pull Request
La Action publica un solo comentario en español con resumen, hallazgos locales de accesibilidad y sugerencias de mentoría. Cada push actualiza ese mismo comentario.

## Opciones (`action.yml`)

### Inputs

| Input | Requerido | Default | Descripción |
| --- | --- | --- | --- |
| `xai_api_key` | No* | `""` | API key de xAI (`${{ secrets.XAI_API_KEY }}`). *Si falta, corre solo reglas locales en modo `fail-open`. |
| `github_token` | No | `${{ github.token }}` | Token con `contents: read` y `pull-requests: write`. |
| `model` | No | `grok-3-mini` | Modelo de xAI a usar. |
| `max_files` | No | `15` | Máximo de archivos del diff a analizar por corrida. |
| `max_diff_chars` | No | `24000` | Límite de caracteres del diff enviados a Grok. |
| `max_findings` | No | `8` | Máximo de hallazgos de Grok a mostrar. |
| `enable_a11y` | No | `true` | Activa las reglas locales `A11Y-01`–`A11Y-10`. |
| `fail_open` | No | `true` | Si Grok falla (`429`/`500`/timeout/JSON inválido), no bloquea el CI. |

### Outputs

| Output | Valores | Descripción |
| --- | --- | --- |
| `findings_count` | número | Total de hallazgos publicados (locales + Grok). |
| `a11y_count` | número | Hallazgos detectados por reglas locales. |
| `grok_status` | `ok` \| `skipped` \| `failed_open` | Estado de la llamada a Grok. |
| `comment_url` | string | URL del comentario creado o actualizado. |

## Seguridad y privacidad

- **BYOK (Bring Your Own Key):** no hay servidor intermedio ni base de datos. Tu `XAI_API_KEY` se registra como secreto (`core.setSecret`) y se redacta antes de emitir cualquier log, error o comentario.
- **Bloqueo de `pull_request_target`:** si detecta `GITHUB_EVENT_NAME === 'pull_request_target'`, la Action **se detiene sin leer el diff ni llamar a Grok** para evitar exposición de secrets en PRs de forks. Usá siempre `pull_request`.
- **Permisos mínimos:** solo `contents: read` y `pull-requests: write`.
- **Defensa contra prompt injection:** el diff se aísla como datos no confiables (`<UNTRUSTED_PR_DIFF>`) y la respuesta de Grok se valida contra un esquema JSON estricto antes de publicar.
- **Tolerancia a fallos (`fail-open`):** ante `429`, `500`, timeout o respuesta inválida, no bloquea el merge.

## Desarrollo local y pruebas ($0)

Las pruebas unitarias e integración corren en local con mocks y fixtures, sin gastar créditos de API:

```bash
npm install
npm run typecheck
npm test
npm run build
```

## Licencia

MIT
