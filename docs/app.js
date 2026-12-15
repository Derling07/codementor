(() => {
  const button = document.getElementById("copy-yaml-btn");
  const status = document.getElementById("copy-status");
  if (!button || !status) return;

  const targetId = button.getAttribute("data-copy-target");
  const codeEl = targetId ? document.getElementById(targetId) : null;
  if (!codeEl) return;

  const defaultLabel = button.textContent.trim();
  let resetTimer = null;

  function showFeedback(message, btnText) {
    status.textContent = message;
    button.textContent = btnText;
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      button.textContent = defaultLabel;
    }, 2400);
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  button.addEventListener("click", async () => {
    const text = codeEl.textContent || "";
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        showFeedback("Workflow YAML copiado al portapapeles.", "Copiado");
        return;
      }
      if (fallbackCopy(text)) {
        showFeedback("Workflow YAML copiado al portapapeles.", "Copiado");
        return;
      }
      showFeedback("No se pudo copiar automáticamente. Seleccionalo manualmente.", defaultLabel);
    } catch {
      if (fallbackCopy(text)) {
        showFeedback("Workflow YAML copiado al portapapeles.", "Copiado");
      } else {
        showFeedback("No se pudo copiar automáticamente. Seleccionalo manualmente.", defaultLabel);
      }
    }
  });
})();
