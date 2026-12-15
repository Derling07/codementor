import type { AddedLine, LocalFinding, ParsedDiffFile, Severity } from '../types.js';

export interface A11yRule {
  id: string;
  severity: Severity;
  extensions: readonly string[];
  title: string;
  why: string;
  suggestion: string;
  test: (line: AddedLine, file: ParsedDiffFile, index: number) => boolean;
}

const MARKUP_EXTS = ['html', 'htm', 'jsx', 'tsx', 'vue'] as const;
const HTML_ONLY_EXTS = ['html', 'htm'] as const;
const STYLE_EXTS = ['css', 'scss'] as const;

function hasAttr(tag: string, attrName: string): boolean {
  const re = new RegExp(`(?:^|\\s|:|v-bind:)${attrName}(?:\\s*=|\\s|>|/)`, 'i');
  return re.test(tag);
}

export const A11Y_RULES: readonly A11yRule[] = [
  {
    id: 'A11Y-01',
    severity: 'error',
    extensions: MARKUP_EXTS,
    title: 'Imagen sin texto alternativo (`alt`)',
    why: 'Los lectores de pantalla no pueden describir la imagen a personas con discapacidad visual.',
    suggestion: 'Agrega `alt="descripción breve"` o `alt=""` si la imagen es puramente decorativa.',
    test: (line) => {
      const match = /<img\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      return !hasAttr(match[0], 'alt');
    },
  },
  {
    id: 'A11Y-02',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Botón sin nombre accesible',
    why: 'Un botón sin nombre accesible se anuncia solo como «botón» en lectores de pantalla.',
    suggestion: 'Agrega texto visible o un `aria-label="Cerrar menú"` descriptivo.',
    test: (line) => {
      const match = /<button\b([^>]*)>([\s\S]*?)<\/button>/i.exec(line.content);
      if (!match) return false;
      const attrs = match[1] ?? '';
      const inner = (match[2] ?? '').trim();
      if (/\baria-label\s*=|\baria-labelledby\s*=|\btitle\s*=/i.test(attrs)) {
        return false;
      }
      // Remove self-closing or paired icon/svg/img tags to check if visible text remains
      const withoutIcons = inner
        .replace(/<(?:svg|i|img|span|Icon\w*)\b[^>]*\/>/gi, '')
        .replace(/<(?:svg|i)\b[^>]*>[\s\S]*?<\/(?:svg|i)>/gi, '')
        .replace(/<[^>]+>/g, '')
        .trim();
      return withoutIcons.length === 0;
    },
  },
  {
    id: 'A11Y-03',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Campo de formulario sin etiqueta asociada',
    why: 'Sin etiqueta asociada, quien usa teclado o lector de pantalla no sabe qué dato escribir.',
    suggestion: 'Agrega un `<label htmlFor="...">` vinculado al `id`, o `aria-label` si no hay etiqueta visible.',
    test: (line) => {
      const match = /<(input|select|textarea)\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      const tag = match[0];
      if (/^<input\b/i.test(tag) && /\btype\s*=\s*["']?(?:hidden|submit|button|reset)["']?/i.test(tag)) {
        return false;
      }
      return !(
        hasAttr(tag, 'id') ||
        hasAttr(tag, 'aria-label') ||
        hasAttr(tag, 'aria-labelledby')
      );
    },
  },
  {
    id: 'A11Y-04',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Elemento no interactivo (`div`/`span`) con evento de clic',
    why: 'Los elementos no interactivos con clic no reciben foco con teclado ni avisan que son clicables.',
    suggestion:
      'Usa un `<button type="button">` nativo; si no es posible, agrega `role="button"`, `tabIndex={0}` y soporte de Enter/Espacio.',
    test: (line) => {
      const match = /<(div|span)\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      const tag = match[0];
      if (!/\bonclick\s*=/i.test(tag)) return false;
      return !(hasAttr(tag, 'role') && hasAttr(tag, 'tabindex'));
    },
  },
  {
    id: 'A11Y-05',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Enlace `<a>` sin destino real',
    why: 'Un enlace sin destino real confunde la navegación por teclado y lectores de pantalla.',
    suggestion: 'Si dispara una acción usa `<button>`; si navega, coloca una URL o ancla real en `href`.',
    test: (line) => {
      const match = /<a\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      const tag = match[0];
      if (!hasAttr(tag, 'href')) return true;
      return /\bhref\s*=\s*["']\s*(?:#|javascript:\s*void\s*\(\s*0\s*\)\s*;?)\s*["']/i.test(tag);
    },
  },
  {
    id: 'A11Y-06',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Uso de `tabIndex` positivo (`> 0`)',
    why: 'Rompe el orden natural de tabulación y vuelve impredecible navegar con teclado.',
    suggestion: 'Usa `tabIndex={0}` para incluirlo en el flujo natural o `tabIndex={-1}` para foco programático.',
    test: (line) => {
      const match = /\btabindex\s*=\s*(?:["']\s*(\d+)\s*["']|\{\s*(\d+)\s*\})/i.exec(line.content);
      if (!match) return false;
      const val = Number.parseInt(match[1] ?? match[2] ?? '0', 10);
      return val > 0;
    },
  },
  {
    id: 'A11Y-07',
    severity: 'warning',
    extensions: STYLE_EXTS,
    title: 'Se elimina el contorno de foco (`outline: none` / `0`)',
    why: 'Quitar el contorno de foco impide ver dónde está el cursor al navegar con teclado.',
    suggestion: 'Usa `:focus-visible` y reemplaza el contorno por un estilo claro (`outline`, `box-shadow` o `border`).',
    test: (line, file, index) => {
      if (!/\boutline\s*:\s*(?:none|0)(?:\s*!important)?\s*;?/i.test(line.content)) {
        return false;
      }
      // Check nearby added lines in the same block for a visible focus replacement
      const windowLines = file.addedLines
        .slice(Math.max(0, index - 2), Math.min(file.addedLines.length, index + 3))
        .map((l) => l.content)
        .join('\n');
      if (/\b(?:box-shadow|border(?:-color)?)\s*:/i.test(windowLines)) {
        return false;
      }
      return true;
    },
  },
  {
    id: 'A11Y-08',
    severity: 'info',
    extensions: HTML_ONLY_EXTS,
    title: 'Etiqueta `<html>` sin atributo `lang`',
    why: 'Los lectores de pantalla necesitan `lang` para pronunciar el contenido en el idioma correcto.',
    suggestion: 'Agrega `lang="es"` (o el idioma correspondiente de la página).',
    test: (line) => {
      const match = /<html\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      return !hasAttr(match[0], 'lang');
    },
  },
  {
    id: 'A11Y-09',
    severity: 'info',
    extensions: MARKUP_EXTS,
    title: 'Uso de `autoFocus` / `autofocus`',
    why: 'Mover el foco automáticamente al cargar puede desorientar a usuarios de lectores de pantalla o móvil.',
    suggestion: 'Evítalo salvo que sea un modal o búsqueda explícitamente abierta por el usuario.',
    test: (line) => /<[a-z][^>]*\bautofocus\b/i.test(line.content),
  },
  {
    id: 'A11Y-10',
    severity: 'warning',
    extensions: MARKUP_EXTS,
    title: 'Enlace con `target="_blank"` sin `rel="noopener"`',
    why: 'Abrir pestañas externas sin `noopener` es un riesgo de seguridad y rendimiento.',
    suggestion: 'Agrega `rel="noopener noreferrer"` junto a `target="_blank"`.',
    test: (line) => {
      const match = /<a\b[^>]*>/i.exec(line.content);
      if (!match) return false;
      const tag = match[0];
      if (!/\btarget\s*=\s*["']_blank["']/i.test(tag)) return false;
      const relMatch = /\brel\s*=\s*["']([^"']*)["']/i.exec(tag);
      if (!relMatch) return true;
      return !/\bnoopener\b/i.test(relMatch[1] ?? '');
    },
  },
];

export function runRulesOnFile(file: ParsedDiffFile): LocalFinding[] {
  const findings: LocalFinding[] = [];
  const applicableRules = A11Y_RULES.filter((rule) => rule.extensions.includes(file.extension));
  if (applicableRules.length === 0) return findings;

  for (let i = 0; i < file.addedLines.length; i += 1) {
    const line = file.addedLines[i];
    if (!line) continue;

    for (const rule of applicableRules) {
      if (rule.test(line, file, i)) {
        findings.push({
          ruleId: rule.id,
          severity: rule.severity,
          file: file.filename,
          line: line.lineNumber,
          title: rule.title,
          why: rule.why,
          suggestion: rule.suggestion,
        });
      }
    }
  }

  return findings;
}
