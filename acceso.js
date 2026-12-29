// Funciones comunes de las páginas de acceso
const $ = (id) => document.getElementById(id);

async function enviar(url, datos) {
  const r = await tributia.fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "No se pudo completar la operación.");
  return d;
}

function destino() {
  // Solo páginas de este mismo sitio (nunca otra dirección)
  const v = new URLSearchParams(location.search).get("volver") || "index.html";
  return /^[a-z]+\.html(#[a-z]*)?$/.test(v) ? v : "index.html";
}

function manejar(form, boton, errorEl, accion) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    boton.disabled = true;
    try { await accion(); }
    catch (err) { errorEl.textContent = err.message; errorEl.hidden = false; }
    finally { boton.disabled = false; }
  });
}

// Botón para mostrar u ocultar la contraseña mientras se escribe
function ojos() {
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.dataset.ojo) return;
    input.dataset.ojo = "1";
    const caja = document.createElement("div");
    caja.className = "con-ojo";
    input.parentNode.insertBefore(caja, input);
    caja.appendChild(input);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ver-clave";
    b.setAttribute("aria-label", "Mostrar contraseña");
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    b.addEventListener("click", () => {
      const ver = input.type === "password";
      input.type = ver ? "text" : "password";
      b.setAttribute("aria-pressed", String(ver));
      b.setAttribute("aria-label", ver ? "Ocultar contraseña" : "Mostrar contraseña");
      input.focus();
    });
    caja.appendChild(b);
  });
}
document.addEventListener("DOMContentLoaded", ojos);
if (document.readyState !== "loading") ojos();
