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
