// =========================================================
// TributIA Perú — interfaz del chat
// Habla con el backend (/api/chat) y muestra las respuestas
// en tiempo real, con citas, cálculos y fuentes.
// =========================================================

const $ = (id) => document.getElementById(id);
const app = $("app");
const conversacion = $("conversacion");
const mensajesEl = $("mensajes");
const bienvenida = $("bienvenida");
const entrada = $("entrada");
const botonEnviar = $("enviar");
const botonDetener = $("detener");

const VERSION_TERMINOS = "2026-12c";
const CLAVE_HISTORIAL = "tributia_conversaciones";
const NOMBRES_HERRAMIENTAS = {
  calcular_igv: "Cálculo de IGV",
  valor_uit: "Conversión de UIT",
  calculadora: "Calculadora",
  buscar_sunat: "Búsqueda adicional",
};

let datosOficiales = { uit: 5500, uitAnio: 2026, tasaIgv: 0.18 };
let conversaciones = cargarHistorial();
let actual = nuevaConversacion();
let controlador = null; // para detener una respuesta
let modo = leer("tributia_modo") === "contribuyente" ? "contribuyente" : "profesional";

// ---------------- Utilidades ----------------
const soles = (n) => "S/ " + n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONO_COPIAR = svg("M9 9h10v10H9zM5 15V5h10");
const ICONO_REPETIR = svg("M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5");
const ICONO_BORRAR = svg("M6 6l12 12M18 6L6 18");
const ICONO_PDF = svg("M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6");
const ICONO_BANDERA = svg("M5 21V4h11l-1.5 4L16 12H5");
const CLASE_TIPO = { "Norma legal": "tipo-norma", "Jurisprudencia": "tipo-juris", "Noticia": "tipo-noticia" };

function guardar(clave, valor) { try { localStorage.setItem(clave, valor); } catch {} }
function leer(clave) { try { return localStorage.getItem(clave); } catch { return null; } }
// Atributos de un enlace a una fuente: los archivos protegidos se abren con la sesión
function enlace(url) {
  return tributia.esProtegido(url)
    ? `href="${escapar(tributia.url(url))}" data-protegido="${escapar(url)}"`
    : `href="${escapar(url)}" target="_blank" rel="noopener"`;
}

// ---------------- Términos ----------------
const modal = $("modal");
const terminosAceptados = () => leer("terminos") === VERSION_TERMINOS;
if (!terminosAceptados()) modal.hidden = false;
$("acepto").addEventListener("change", (e) => ($("continuar").disabled = !e.target.checked));
$("continuar").addEventListener("click", () => {
  guardar("terminos", VERSION_TERMINOS);
  modal.hidden = true;
  entrada.focus();
});

// ---------------- Estado del servidor ----------------
$("salir").addEventListener("click", () => tributia.salir());

tributia.fetch("/api/estado")
  .then((r) => { if (r.status === 401) { location.replace("login.html"); throw new Error("sin sesión"); } return r.json(); })
  .then((d) => {
    if (!d.usuario) { location.replace("login.html"); return; }
    document.querySelectorAll(".producto").forEach((el) => (el.textContent = d.producto));
    document.title = `${d.producto} — Asistente tributario con IA`;
    document.querySelectorAll(".texto-motor").forEach((e) => (e.textContent = e.dataset[d.proveedor === "claude" ? "claude" : "ollama"]));
    if (d.usuario) {
      const ROL = { administrador: "Administrador", especialista: "Especialista", usuario: "Usuario" };
      $("cuenta-nombre").textContent = `${d.usuario.nombre || d.usuario.correo} · ${ROL[d.usuario.rol] || ""}`;
      const equipo = d.usuario.rol !== "usuario";
      $("enlace-panel").hidden = !equipo;
      $("boton-panel").hidden = !equipo;
      $("panel-movil").hidden = !equipo;
      $("cuenta").hidden = false;
    }
    if (d.uit) datosOficiales = { uit: d.uit.valor, uitAnio: d.uit.anio, tasaIgv: d.tasa_igv ?? 0.18 };
    $("uit-ref").textContent = `UIT ${datosOficiales.uitAnio}`;
    calcularUit();
    calcularIgv();
    const estado = $("estado");
    if (!d.fragmentos) {
      estado.className = "estado error";
      $("estado-texto").textContent = "Sin documentos. Ejecuta la recolección.";
    } else {
      estado.className = "estado ok";
      $("estado-texto").textContent = `Modelo ${d.modelo}, ${d.documentos_indexados} documentos oficiales`;
      if (d.actualizado) { $("vigencia").textContent = `Base actualizada al ${d.actualizado}`; $("vigencia").hidden = false; }
    }
  })
  .catch(() => {
    $("estado").className = "estado error";
    $("estado-texto").textContent = "El servidor no responde. Inicia el agente en la Terminal.";
  });

// ---------------- Calculadora rápida ----------------
document.querySelectorAll(".pestanas button").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".pestanas button").forEach((x) => x.setAttribute("aria-selected", x === b));
    $("calc-igv").hidden = b.dataset.calc !== "igv";
    $("calc-uit").hidden = b.dataset.calc !== "uit";
  })
);
function pintarTicket(id, valores) {
  $(id).querySelectorAll("dd").forEach((dd, i) => (dd.textContent = valores[i] ?? "—"));
}
function calcularIgv() {
  const monto = parseFloat($("igv-monto").value);
  if (!(monto >= 0)) return pintarTicket("igv-resultado", []);
  const t = datosOficiales.tasaIgv;
  const base = $("igv-incluye").checked ? monto / (1 + t) : monto;
  pintarTicket("igv-resultado", [soles(base), soles(base * t), soles(base * (1 + t))]);
}
function calcularUit() {
  const n = parseFloat($("uit-cantidad").value);
  pintarTicket("uit-resultado", [soles(datosOficiales.uit), n >= 0 ? soles(n * datosOficiales.uit) : "—"]);
}
$("igv-monto").addEventListener("input", calcularIgv);
$("igv-incluye").addEventListener("change", calcularIgv);
$("uit-cantidad").addEventListener("input", calcularUit);

// ---------------- Historial ----------------
function nuevaConversacion() {
  return { id: Date.now().toString(36), titulo: "", fecha: Date.now(), mensajes: [] };
}
function cargarHistorial() {
  try { return JSON.parse(leer(CLAVE_HISTORIAL)) || []; } catch { return []; }
}
function guardarHistorial() {
  if (actual.mensajes.length) {
    const i = conversaciones.findIndex((c) => c.id === actual.id);
    if (i >= 0) conversaciones[i] = actual; else conversaciones.unshift(actual);
  }
  conversaciones = conversaciones.slice(0, 40);
  guardar(CLAVE_HISTORIAL, JSON.stringify(conversaciones));
  pintarHistorial();
}
function pintarHistorial() {
  const lista = $("lista-historial");
  lista.innerHTML = "";
  $("historial-vacio").hidden = conversaciones.length > 0;
  for (const c of conversaciones) {
    const li = document.createElement("li");
    if (c.id === actual.id) li.className = "activa";
    li.innerHTML = `<button class="abrir" type="button" title="${escapar(c.titulo)}">${escapar(c.titulo)}</button>
      <button class="borrar" type="button" aria-label="Borrar consulta: ${escapar(c.titulo)}">${ICONO_BORRAR}</button>`;
    li.querySelector(".abrir").addEventListener("click", () => abrirConversacion(c.id));
    li.querySelector(".borrar").addEventListener("click", () => borrarConversacion(c.id));
    lista.appendChild(li);
  }
}
function abrirConversacion(id) {
  if (controlador) return;
  const c = conversaciones.find((x) => x.id === id);
  if (!c) return;
  actual = c;
  mensajesEl.innerHTML = "";
  bienvenida.hidden = true;
  c.mensajes.forEach((m, i) => {
    if (m.role === "user") pintarPregunta(m.content);
    else pintarRespuesta(crearRespuesta(), m, i === c.mensajes.length - 1);
  });
  pintarHistorial();
  cerrarMenu();
  conversacion.scrollTop = conversacion.scrollHeight;
}
function borrarConversacion(id) {
  conversaciones = conversaciones.filter((c) => c.id !== id);
  if (actual.id === id) empezarDeNuevo();
  guardarHistorial();
}
function empezarDeNuevo() {
  if (controlador) controlador.abort();
  actual = nuevaConversacion();
  mensajesEl.innerHTML = "";
  bienvenida.hidden = false;
  pintarHistorial();
  cerrarMenu();
  entrada.focus();
}
$("nueva").addEventListener("click", empezarDeNuevo);

// ---------------- Formato de las respuestas ----------------
function enLinea(t, fuentes) {
  return t
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[(\d{1,2})\]/g, (m, n) => {
      const f = fuentes[Number(n) - 1];
      return f
        ? `<a class="cita" ${enlace(f.url)} title="${escapar((f.sitio ? f.sitio + ": " : "") + f.titulo)}">${n}</a>`
        : m;
    });
}
function markdown(texto, fuentes = []) {
  const lineas = escapar(texto).split("\n");
  let html = "", lista = null, tabla = null;
  const cerrarLista = () => { if (lista) { html += `</${lista}>`; lista = null; } };
  const cerrarTabla = () => {
    if (!tabla) return;
    const [cab, ...filas] = tabla.filter((f) => !/^\s*\|?\s*:?-{2,}/.test(f));
    const celdas = (f) => f.replace(/^\s*\||\|\s*$/g, "").split("|").map((c) => enLinea(c.trim(), fuentes));
    html += "<table><thead><tr>" + celdas(cab).map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>" +
      filas.map((f) => "<tr>" + celdas(f).map((c) => `<td>${c}</td>`).join("") + "</tr>").join("") + "</tbody></table>";
    tabla = null;
  };
  for (const l of lineas) {
    let m;
    if (/^\s*\|.*\|\s*$/.test(l)) { cerrarLista(); (tabla ||= []).push(l); continue; }
    cerrarTabla();
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) {
      if (lista !== "ul") { cerrarLista(); html += "<ul>"; lista = "ul"; }
      html += `<li>${enLinea(m[1], fuentes)}</li>`;
    } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
      if (lista !== "ol") { cerrarLista(); html += "<ol>"; lista = "ol"; }
      html += `<li>${enLinea(m[1], fuentes)}</li>`;
    } else if ((m = l.match(/^\s*\*\*([^*]{2,60})\*\*:?\s*$/))) {
      cerrarLista(); html += `<h3>${enLinea(m[1], fuentes)}</h3>`;
    } else if ((m = l.match(/^#{1,4}\s+(.*)/))) {
      cerrarLista(); html += `<h3>${enLinea(m[1], fuentes)}</h3>`;
    } else if (l.trim() === "") {
      cerrarLista();
    } else {
      cerrarLista(); html += `<p>${enLinea(l, fuentes)}</p>`;
    }
  }
  cerrarLista(); cerrarTabla();
  return html;
}

// ---------------- Pintar mensajes ----------------
function pintarPregunta(texto) {
  bienvenida.hidden = true;
  const div = document.createElement("div");
  div.className = "pregunta";
  div.textContent = texto;
  mensajesEl.appendChild(div);
}
function crearRespuesta() {
  const art = document.createElement("article");
  art.className = "respuesta";
  mensajesEl.appendChild(art);
  return art;
}
function pintarRespuesta(art, m, esUltima, enCurso = false) {
  const calc = m.herramientas?.length
    ? `<div class="calculos">${[...new Set(m.herramientas)].map((h) => `<span>${escapar(NOMBRES_HERRAMIENTAS[h] || h)}</span>`).join("")}</div>`
    : "";
  let cuerpo;
  if (!m.content && enCurso) {
    cuerpo = `<div class="escribiendo" role="status"><i></i><i></i><i></i><span class="estado-trabajo">${
      m.fuentes?.length ? "Leyendo las fuentes…" : "Buscando en las fuentes oficiales…"}</span></div>`;
  } else {
    cuerpo = markdown(m.content, m.fuentes || []);
  }
  art.innerHTML = calc + `<div class="cuerpo${enCurso && m.content ? " cursor" : ""}">${cuerpo}</div>`;
  if (enCurso) return;

  if (m.fuentes?.length) {
    art.insertAdjacentHTML("beforeend", `<section class="fuentes"><h4>Fuentes</h4><ol>${m.fuentes.map((f) =>
      `<li><span>${f.tipo ? `<span class="tipo ${CLASE_TIPO[f.tipo] || ""}">${escapar(f.tipo)}</span>` : ""}${f.sitio ? `<span class="sitio">${escapar(f.sitio)}: </span>` : ""}<a ${enlace(f.url)}>${escapar(f.titulo || f.url)}</a>${f.fecha ? ` <span class="fecha">(consultado el ${escapar(f.fecha)})</span>` : ""}</span></li>`
    ).join("")}</ol></section>`);
  }
  const acciones = document.createElement("div");
  acciones.className = "acciones";
  acciones.innerHTML =
    `<button class="accion copiar" type="button">${ICONO_COPIAR}<span>Copiar con citas</span></button>` +
    `<button class="accion exportar" type="button">${ICONO_PDF}<span>Exportar PDF</span></button>` +
    `<button class="accion reportar" type="button">${ICONO_BANDERA}<span>Reportar error</span></button>` +
    (esUltima ? `<button class="accion repetir" type="button">${ICONO_REPETIR}<span>Volver a responder</span></button>` : "");
  acciones.querySelector(".copiar").addEventListener("click", async (e) => {
    const etiqueta = e.currentTarget.querySelector("span");
    try { await navigator.clipboard.writeText(textoConCitas(m)); etiqueta.textContent = "Copiado"; }
    catch { etiqueta.textContent = "No se pudo copiar"; }
    setTimeout(() => (etiqueta.textContent = "Copiar con citas"), 1800);
  });
  acciones.querySelector(".exportar").addEventListener("click", () => exportarPdf(m, preguntaDe(m)));
  acciones.querySelector(".reportar").addEventListener("click", () => abrirReporte(art, m));
  acciones.querySelector(".repetir")?.addEventListener("click", volverAResponder);
  art.appendChild(acciones);
}

// ---------------- Copiar, exportar y reportar ----------------
function preguntaDe(m) {
  const i = actual.mensajes.indexOf(m);
  for (let j = (i < 0 ? actual.mensajes.length : i) - 1; j >= 0; j--)
    if (actual.mensajes[j].role === "user") return actual.mensajes[j].content;
  return "";
}
function listaFuentesTexto(m) {
  return (m.fuentes || []).map((f) =>
    `[${f.n}] ${f.tipo ? f.tipo + ". " : ""}${f.sitio ? f.sitio + ": " : ""}${f.titulo}. ${tributia.url(f.url)}${f.fecha ? ` (consultado el ${f.fecha})` : ""}`
  ).join("\n");
}
function textoConCitas(m) {
  const fuentes = listaFuentesTexto(m);
  return m.content.replace(/\*\*/g, "") + (fuentes ? "\n\nFuentes:\n" + fuentes : "");
}
function exportarPdf(m, pregunta) {
  const producto = document.querySelector(".nombre-marca").textContent;
  const fecha = new Date().toLocaleDateString("es-PE", { day: "2-digit", month: "long", year: "numeric" });
  const fuentes = (m.fuentes || []).map((f) =>
    `<li>${f.tipo ? `<b>${escapar(f.tipo)}.</b> ` : ""}${escapar(f.sitio ? f.sitio + ": " : "")}${escapar(f.titulo)}<br><span>${escapar(tributia.url(f.url))}${f.fecha ? ` (consultado el ${escapar(f.fecha)})` : ""}</span></li>`).join("");
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${escapar(producto)}: consulta tributaria</title>
  <style>
    @page { margin: 22mm 20mm; }
    body { font-family: "Iowan Old Style", Charter, Georgia, serif; font-size: 11.5pt; line-height: 1.55; color: #1a1d21; }
    header { border-bottom: 2px solid #1f3a5f; padding-bottom: 8px; margin-bottom: 18px; font-family: -apple-system, Helvetica, sans-serif; }
    header b { color: #1f3a5f; font-size: 14pt; } header span { float: right; color: #5b6470; font-size: 9.5pt; margin-top: 5px; }
    .pregunta { font-family: -apple-system, Helvetica, sans-serif; background: #e6ecf3; padding: 10px 14px; border-radius: 6px; margin-bottom: 16px; }
    h3 { font-family: -apple-system, Helvetica, sans-serif; font-size: 10.5pt; color: #1f3a5f; margin: 16px 0 4px; }
    table { border-collapse: collapse; width: 100%; font-family: -apple-system, Helvetica, sans-serif; font-size: 10pt; }
    th, td { border-bottom: 1px solid #ccc; padding: 5px 6px; text-align: left; }
    .cita { font-family: -apple-system, Helvetica, sans-serif; font-size: 8pt; font-weight: 700; background: #f7e9a8; padding: 0 3px; color: #1a1d21; text-decoration: none; }
    .fuentes { margin-top: 22px; border-top: 1px solid #ccc; padding-top: 8px; font-size: 9.5pt; font-family: -apple-system, Helvetica, sans-serif; }
    .fuentes span { color: #5b6470; word-break: break-all; }
    footer { margin-top: 26px; font-size: 8.5pt; color: #5b6470; font-family: -apple-system, Helvetica, sans-serif; }
  </style></head><body>
  <header><b>${escapar(producto)}</b><span>${escapar(fecha)}</span></header>
  ${pregunta ? `<div class="pregunta"><b>Consulta:</b> ${escapar(pregunta)}</div>` : ""}
  ${markdown(m.content, m.fuentes || [])}
  ${fuentes ? `<div class="fuentes"><b>Fuentes</b><ol>${fuentes}</ol></div>` : ""}
  <footer>Documento generado por ${escapar(producto)}, tecnología basada en un agente de inteligencia artificial. Información orientativa: no constituye asesoría legal ni contable y debe verificarse en las fuentes oficiales citadas.</footer>
  </body></html>`;
  const marco = document.createElement("iframe");
  marco.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(marco);
  marco.srcdoc = html;
  marco.onload = () => { marco.contentWindow.focus(); marco.contentWindow.print(); setTimeout(() => marco.remove(), 60000); };
}
function abrirReporte(art, m) {
  if (art.querySelector(".reporte")) return art.querySelector(".reporte textarea")?.focus();
  const caja = document.createElement("div");
  caja.className = "reporte";
  caja.innerHTML = `<label for="rep-${actual.id}">¿Qué está mal en esta respuesta? Se guardarán la consulta, la respuesta y tu comentario para revisarlos.</label>
    <textarea id="rep-${actual.id}" rows="2" maxlength="2000" placeholder="Por ejemplo: la norma citada está derogada, el plazo es otro…"></textarea>
    <div class="fila"><button type="button" class="cancelar">Cancelar</button><button type="button" class="enviar-reporte">Enviar reporte</button></div>`;
  caja.querySelector(".cancelar").addEventListener("click", () => caja.remove());
  caja.querySelector(".enviar-reporte").addEventListener("click", async () => {
    const comentario = caja.querySelector("textarea").value.trim();
    try {
      const r = await tributia.fetch("/api/reporte", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta: preguntaDe(m), respuesta: m.content, comentario, modo: m.modo || modo }) });
      if (!r.ok) throw new Error();
      caja.innerHTML = "<p>Reporte enviado. Gracias: se usará para corregir el agente.</p>";
      setTimeout(() => caja.remove(), 4000);
    } catch {
      caja.querySelector("label").textContent = "No se pudo enviar el reporte. Revisa que el agente esté encendido e inténtalo de nuevo.";
    }
  });
  art.appendChild(caja);
  caja.querySelector("textarea").focus();
}

// ---------------- Modo de respuesta ----------------
function pintarModo() {
  document.querySelectorAll(".modos button").forEach((b) => b.setAttribute("aria-checked", b.dataset.modo === modo));
}
document.querySelectorAll(".modos button").forEach((b) =>
  b.addEventListener("click", () => { modo = b.dataset.modo; guardar("tributia_modo", modo); pintarModo(); entrada.focus(); })
);
pintarModo();

// ---------------- Enviar y recibir ----------------
function ocupado(si) {
  botonEnviar.hidden = si;
  botonDetener.hidden = !si;
  document.querySelectorAll(".accion.repetir").forEach((b) => (b.disabled = si));
}

async function pedirRespuesta() {
  const art = crearRespuesta();
  const m = { role: "assistant", content: "", fuentes: [], herramientas: [], modo };
  pintarRespuesta(art, m, true, true);
  conversacion.scrollTop = conversacion.scrollHeight;
  controlador = new AbortController();
  ocupado(true);
  let error = null;

  try {
    const r = await tributia.fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modo, mensajes: actual.mensajes.map(({ role, content }) => ({ role, content })) }),
      signal: controlador.signal,
    });
    if (r.status === 401) { location.replace("login.html"); return; }
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new Error(typeof d.detail === "string" ? d.detail : "El servidor no pudo procesar la consulta.");
    }
    const lector = r.body.getReader();
    const deco = new TextDecoder();
    let resto = "";
    while (true) {
      const { value, done } = await lector.read();
      if (done) break;
      resto += deco.decode(value, { stream: true });
      const lineas = resto.split("\n");
      resto = lineas.pop();
      for (const linea of lineas) {
        if (!linea.trim()) continue;
        const ev = JSON.parse(linea);
        if (ev.tipo === "fuentes") m.fuentes = ev.fuentes;
        else if (ev.tipo === "texto") m.content += ev.texto;
        else if (ev.tipo === "herramienta") m.herramientas.push(ev.nombre);
        else if (ev.tipo === "error") error = ev.detalle;
      }
      const cerca = conversacion.scrollHeight - conversacion.scrollTop - conversacion.clientHeight < 120;
      pintarRespuesta(art, m, true, true);
      if (cerca) conversacion.scrollTop = conversacion.scrollHeight;
    }
    if (error) throw new Error(error);
  } catch (e) {
    if (e.name === "AbortError") {
      m.content = (m.content.trim() + "\n\n*(Respuesta detenida)*").trim();
    } else {
      art.className = "respuesta error";
      art.textContent = e.message + " Revisa que el agente y Ollama estén encendidos.";
      actual.mensajes.pop(); // la pregunta queda sin respuesta: se podrá reenviar
      controlador = null;
      ocupado(false);
      return;
    }
  }
  controlador = null;
  ocupado(false);
  m.content = m.content.trim() || "No obtuve respuesta del modelo. Prueba de nuevo.";
  document.querySelectorAll(".accion.repetir").forEach((b) => b.remove());
  pintarRespuesta(art, m, true);
  actual.mensajes.push(m);
  guardarHistorial();
}

async function enviar(texto) {
  texto = texto.trim();
  if (!texto || controlador) return;
  if (!terminosAceptados()) { modal.hidden = false; return; }
  if (!actual.titulo) actual.titulo = texto.length > 60 ? texto.slice(0, 57) + "…" : texto;
  pintarPregunta(texto);
  actual.mensajes.push({ role: "user", content: texto });
  entrada.value = "";
  ajustarAltura();
  await pedirRespuesta();
  entrada.focus();
}

function volverAResponder() {
  if (controlador) return;
  const ultima = actual.mensajes[actual.mensajes.length - 1];
  if (!ultima || ultima.role !== "assistant") return;
  actual.mensajes.pop();
  mensajesEl.lastElementChild?.remove();
  pedirRespuesta();
}

// ---------------- Eventos ----------------
function ajustarAltura() {
  entrada.style.height = "auto";
  entrada.style.height = Math.min(entrada.scrollHeight, 200) + "px";
}
$("formulario").addEventListener("submit", (e) => { e.preventDefault(); enviar(entrada.value); });
entrada.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(entrada.value); }
});
entrada.addEventListener("input", ajustarAltura);
botonDetener.addEventListener("click", () => controlador?.abort());
document.querySelectorAll(".sugerencia").forEach((b) => b.addEventListener("click", () => enviar(b.textContent)));

// Menú en móvil
function cerrarMenu() { app.classList.remove("menu-abierto"); $("velo").hidden = true; }
$("abrir-menu").addEventListener("click", () => { app.classList.add("menu-abierto"); $("velo").hidden = false; });
$("velo").addEventListener("click", cerrarMenu);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMenu(); });

pintarHistorial();
