// Panel del especialista: fuentes, evaluación a ciegas, avance del modelo, reportes y usuarios
const $ = (id) => document.getElementById(id);
let yo = null;

function esc(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fecha(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
}
// Texto con **negritas**, listas y párrafos, sin permitir HTML
function formato(t) {
  const lineas = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split("\n");
  let html = "", lista = false;
  for (const l of lineas) {
    const item = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (item) { if (!lista) { html += "<ul>"; lista = true; } html += `<li>${item[1]}</li>`; continue; }
    if (lista) { html += "</ul>"; lista = false; }
    if (l.trim()) html += `<p>${l}</p>`;
  }
  return html + (lista ? "</ul>" : "");
}
async function api(url, opciones = {}) {
  const r = await tributia.fetch(url, opciones);
  if (r.status === 401) { location.replace("login.html?volver=" + encodeURIComponent("panel.html" + location.hash)); throw new Error("Sesión cerrada"); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "No se pudo completar la operación.");
  return d;
}
const enviarJSON = (url, datos) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
function mostrar(el, texto) { el.textContent = texto; el.hidden = !texto; }

// ---------------- Navegación ----------------
const cargadores = {};
function ir() {
  let sec = location.hash.slice(1) || "fuentes";
  if (sec === "usuarios" && yo?.rol !== "administrador") sec = "fuentes";
  document.querySelectorAll("[data-panel]").forEach((s) => (s.hidden = s.dataset.panel !== sec));
  document.querySelectorAll("[data-seccion]").forEach((a) => a.setAttribute("aria-current", a.dataset.seccion === sec ? "page" : "false"));
  cargadores[sec]?.();
}
window.addEventListener("hashchange", ir);

$("salir").addEventListener("click", () => tributia.salir());

// Enlace a una fuente: los archivos subidos se abren con la sesión
function enlace(url) {
  return tributia.esProtegido(url)
    ? `href="${esc(tributia.url(url))}" data-protegido="${esc(url)}"`
    : `href="${esc(url)}" target="_blank" rel="noopener"`;
}

// ---------------- Fuentes ----------------
const ORIGEN = { enlace: "Enlace", archivo: "Archivo" };
cargadores.fuentes = async () => {
  const d = await api("/api/panel/fuentes");
  document.querySelectorAll(".selector-tipo").forEach((s) => {
    if (!s.options.length) s.innerHTML = d.tipos.map((t) => `<option>${esc(t)}</option>`).join("");
  });
  $("fuentes-vacio").hidden = d.fuentes.length > 0;
  $("lista-fuentes").innerHTML = d.fuentes.map((f) => `
    <tr class="${f.estado === "retirada" ? "retirada" : ""}">
      <td><a ${enlace(f.origen === "enlace" ? f.url : "/fuente/" + f.id)}>${esc(f.titulo)}</a>
        ${f.nota ? `<br><small>${esc(f.nota)}</small>` : ""}</td>
      <td>${esc(f.tipo_fuente)}${f.fecha_norma ? `<br><small>${esc(f.fecha_norma)}</small>` : ""}</td>
      <td>${ORIGEN[f.origen] || f.origen}${f.nombre_archivo ? `<br><small>${esc(f.nombre_archivo)}</small>` : ""}</td>
      <td>${f.fragmentos}</td>
      <td>${esc(f.subido_por_nombre || f.subido_por_correo || "—")}</td>
      <td>${fecha(f.creado)}</td>
      <td>${f.estado === "publicada" ? "En la memoria" : "Retirada"}</td>
      <td><button type="button" class="enlace-boton" data-fuente="${f.id}" data-accion="${f.estado === "publicada" ? "retirar" : "restaurar"}">
        ${f.estado === "publicada" ? "Retirar" : "Restaurar"}</button></td>
    </tr>`).join("");
};
$("lista-fuentes").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fuente]");
  if (!b) return;
  if (b.dataset.accion === "retirar" && !confirm("¿Retirar esta fuente de la memoria del agente? Podrás restaurarla después.")) return;
  b.disabled = true;
  try { await api(`/api/panel/fuentes/${b.dataset.fuente}/${b.dataset.accion}`, { method: "POST" }); }
  catch (err) { alert(err.message); }
  cargadores.fuentes();
});

$("form-enlace").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrar($("error-enlace"), ""); mostrar($("ok-enlace"), "");
  $("b-enlace").disabled = true; $("b-enlace").textContent = "Leyendo el enlace…";
  try {
    await enviarJSON("/api/panel/fuentes/enlace", { url: $("e-url").value, titulo: $("e-titulo").value,
      tipo: $("e-tipo").value, fecha: $("e-fecha").value, nota: $("e-nota").value });
    mostrar($("ok-enlace"), "Listo: la fuente ya está en la memoria del agente.");
    $("form-enlace").reset();
    cargadores.fuentes();
  } catch (err) { mostrar($("error-enlace"), err.message); }
  finally { $("b-enlace").disabled = false; $("b-enlace").textContent = "Leer y agregar"; }
});

$("form-archivo").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrar($("error-archivo"), ""); mostrar($("ok-archivo"), "");
  const archivo = $("a-archivo").files[0];
  if (!archivo) return;
  if (archivo.size > 15 * 1024 * 1024) { mostrar($("error-archivo"), "El archivo pesa más de 15 MB."); return; }
  const datos = new FormData();
  datos.append("archivo", archivo);
  for (const [k, id] of [["titulo", "a-titulo"], ["tipo", "a-tipo"], ["fecha", "a-fecha"], ["nota", "a-nota"]]) datos.append(k, $(id).value);
  $("b-archivo").disabled = true; $("b-archivo").textContent = "Leyendo el archivo…";
  try {
    await api("/api/panel/fuentes/archivo", { method: "POST", body: datos });
    mostrar($("ok-archivo"), "Listo: el archivo ya está en la memoria del agente.");
    $("form-archivo").reset();
    cargadores.fuentes();
  } catch (err) { mostrar($("error-archivo"), err.message); }
  finally { $("b-archivo").disabled = false; $("b-archivo").textContent = "Subir y agregar"; }
});

// ---------------- Evaluar ----------------
let casoActual = null;
cargadores.evaluar = async () => {
  const d = await api("/api/panel/evaluar");
  $("aviso-comparacion").hidden = d.comparando;
  pintarPendientes(d.pendientes);
  if (!casoActual && d.pendientes.length) abrirCaso(d.pendientes[0].id);
  if (!d.pendientes.length && !casoActual) $("caso").hidden = true;
};
function pintarPendientes(lista) {
  $("pendientes-vacio").hidden = lista.length > 0;
  $("contador-pend").textContent = lista.length;
  $("contador-pend").hidden = !lista.length;
  $("lista-pendientes").innerHTML = lista.map((p) => `
    <li><button type="button" data-caso="${p.id}" aria-current="${casoActual?.id === p.id}">
      <span>${esc(p.pregunta.slice(0, 110))}${p.pregunta.length > 110 ? "…" : ""}</span>
      <small>${fecha(p.creado)} · ${p.modo === "contribuyente" ? "Contribuyente" : "Profesional"}</small></button></li>`).join("");
}
$("lista-pendientes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-caso]");
  if (b) abrirCaso(Number(b.dataset.caso));
});

async function abrirCaso(id) {
  try { casoActual = await api(`/api/panel/evaluar/${id}`); }
  catch (err) { alert(err.message); return; }
  const c = casoActual;
  $("caso").hidden = false;
  $("form-evaluar").reset();
  $("form-evaluar").querySelectorAll("input, textarea, #b-evaluar").forEach((x) => (x.disabled = false));
  $("b-evaluar").hidden = false; $("b-siguiente").hidden = true;
  mostrar($("error-evaluar"), "");
  $("rev-a").textContent = ""; $("rev-b").textContent = "";
  $("caso-modo").textContent = c.modo === "contribuyente" ? "Modo contribuyente" : "Modo profesional";
  $("caso-pregunta").textContent = c.pregunta;
  $("caso-contexto-caja").hidden = !c.contexto.length;
  $("caso-contexto").innerHTML = c.contexto.map((m) => `<p><b>${m.role === "user" ? "Usuario" : "Agente"}:</b> ${esc(m.content.slice(0, 600))}</p>`).join("");
  $("caso-fuentes").innerHTML = c.fuentes.map((f) => `<li><a ${enlace(f.url)}>${esc(f.titulo || f.url)}</a> <small>${esc(f.tipo || "")}</small></li>`).join("");
  $("texto-a").innerHTML = formato(c.a.texto);
  $("texto-b").innerHTML = formato(c.b.texto);
  document.querySelectorAll("#lista-pendientes [data-caso]").forEach((b) => b.setAttribute("aria-current", Number(b.dataset.caso) === id));
  $("caso").scrollIntoView({ block: "start", behavior: "smooth" });
}

const NOMBRE_MOTOR = { claude: "Claude", propio: "Modelo propio" };
$("form-evaluar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  mostrar($("error-evaluar"), "");
  $("b-evaluar").disabled = true;
  try {
    const r = await enviarJSON(`/api/panel/evaluar/${casoActual.id}`, {
      clave_a: casoActual.a.clave, clave_b: casoActual.b.clave,
      calif_a: f.get("calif_a"), calif_b: f.get("calif_b"),
      cita_a: f.get("cita_a") === "on", cita_b: f.get("cita_b") === "on",
      preferida: f.get("preferida"), nota: $("ev-nota").value, correccion: $("ev-correccion").value });
    $("rev-a").textContent = `· ${NOMBRE_MOTOR[r.revelado.a]}`;
    $("rev-b").textContent = `· ${NOMBRE_MOTOR[r.revelado.b]}`;
    e.target.querySelectorAll("input, textarea").forEach((x) => (x.disabled = true));
    $("b-evaluar").hidden = true; $("b-siguiente").hidden = false; $("b-siguiente").focus();
    const d = await api("/api/panel/evaluar");
    pintarPendientes(d.pendientes);
  } catch (err) { mostrar($("error-evaluar"), err.message); $("b-evaluar").disabled = false; }
});
$("b-siguiente").addEventListener("click", async () => {
  casoActual = null;
  const d = await api("/api/panel/evaluar");
  pintarPendientes(d.pendientes);
  if (d.pendientes.length) abrirCaso(d.pendientes[0].id); else $("caso").hidden = true;
});

// ---------------- Avance ----------------
function barra(valor, clase) {
  return `<span class="barra"><span class="relleno ${clase}" style="width:${Math.max(0, Math.min(100, valor))}%"></span></span>`;
}
cargadores.avance = async () => {
  const d = await api("/api/panel/tablero");
  const t = d.totales;
  $("cifras").innerHTML = [
    ["Consultas guardadas", t.consultas], ["Con respuesta del modelo propio", t.con_propio],
    ["Evaluaciones", t.evaluaciones], ["Fuentes de especialistas", t.fuentes],
  ].map(([e, v]) => `<div class="cifra-panel"><strong>${v ?? 0}</strong><span>${e}</span></div>`).join("") +
    `<p class="nota-cifras">Modelo propio actual: <b>${esc(d.modelo_propio || "sin configurar")}</b>, versión <b>${esc(d.version_actual)}</b>. Claude: <b>${esc(d.modelo_claude)}</b>.
     ${t.errores_propio ? ` El modelo propio falló en ${t.errores_propio} consultas (por ejemplo, porque la Mac estaba apagada).` : ""}</p>`;
  $("avance-vacio").hidden = d.versiones.length > 0;
  $("versiones").innerHTML = d.versiones.slice().reverse().map((v) => `
    <article class="tarjeta version">
      <header><h2>Versión ${esc(v.version)}</h2><small>${v.evaluaciones} evaluaciones · del ${esc(v.desde)} al ${esc(v.hasta)}</small></header>
      <table class="tabla-panel comparacion">
        <thead><tr><th></th><th>Modelo propio</th><th>Claude</th></tr></thead>
        <tbody>
          <tr><td>Puntaje</td><td>${barra(v.propio.puntaje, "propio")} <b>${v.propio.puntaje}</b></td><td>${barra(v.claude.puntaje, "claude")} <b>${v.claude.puntaje}</b></td></tr>
          <tr><td>Correctas</td><td>${v.propio.correcta} %</td><td>${v.claude.correcta} %</td></tr>
          <tr><td>Parciales</td><td>${v.propio.parcial} %</td><td>${v.claude.parcial} %</td></tr>
          <tr><td>Incorrectas</td><td>${v.propio.incorrecta} %</td><td>${v.claude.incorrecta} %</td></tr>
          <tr><td>Cita bien la base legal</td><td>${v.propio.cita} %</td><td>${v.claude.cita} %</td></tr>
        </tbody>
      </table>
      <p class="resumen-version">Los especialistas prefirieron el modelo propio en el <b>${v.preferido_propio} %</b> de los casos (empates: ${v.empates} %).
        ${v.brecha > 0 ? `Le faltan <b>${v.brecha} puntos</b> para alcanzar a Claude.` : `Alcanzó o superó a Claude en esta muestra.`}
        ${v.evaluaciones < 30 ? " <i>Con menos de 30 evaluaciones el resultado todavía es poco confiable.</i>" : ""}</p>
    </article>`).join("");
  $("por-especialista").innerHTML = d.por_especialista.map((p) => `<li>${esc(p.nombre)}: <b>${p.n}</b></li>`).join("") || "<li>—</li>";
};

// ---------------- Reportes ----------------
cargadores.reportes = async () => {
  const d = await api("/api/panel/reportes");
  $("reportes-vacio").hidden = d.reportes.length > 0;
  $("lista-reportes").innerHTML = d.reportes.map((r) => `
    <article class="tarjeta reporte">
      <header><b>${esc(r.nombre || r.correo || "Usuario")}</b> <small>${fecha(r.creado)} · ${esc(r.modo)}</small></header>
      <p><b>Pregunta:</b> ${esc(r.pregunta)}</p>
      ${r.comentario ? `<p><b>Comentario:</b> ${esc(r.comentario)}</p>` : ""}
      <details><summary>Respuesta reportada</summary><div class="texto-respuesta">${formato(r.respuesta)}</div></details>
    </article>`).join("");
};

// ---------------- Usuarios ----------------
const ROLES = { administrador: "Administrador", especialista: "Especialista", usuario: "Usuario" };
function mostrarEnlace(correo, token, horas) {
  $("enlace-valor").value = `${location.origin}/activar.html#${token}`;
  $("enlace-texto").textContent = `Enlace de activación para ${correo} (vence en ${horas} horas):`;
  $("enlace-generado").hidden = false;
}
cargadores.usuarios = async () => {
  const d = await api("/api/admin/usuarios");
  $("lista-usuarios").innerHTML = d.usuarios.map((u) => `
    <tr class="${u.activo ? "" : "retirada"}">
      <td>${esc(u.nombre || "—")}</td><td>${esc(u.correo)}</td>
      <td><select data-rol="${u.id}" aria-label="Rol de ${esc(u.correo)}">
        ${Object.entries(ROLES).map(([v, n]) => `<option value="${v}" ${u.rol === v ? "selected" : ""}>${n}</option>`).join("")}</select></td>
      <td>${!u.activo ? "Desactivada" : u.pendiente ? "Sin activar" : "Activa"}</td>
      <td>${fecha(u.ultimo_acceso)}</td>
      <td class="acciones-fila">
        <button type="button" class="enlace-boton" data-enlace="${u.id}" data-correo="${esc(u.correo)}">${u.pendiente ? "Nuevo enlace" : "Restablecer contraseña"}</button>
        ${u.id === yo.id ? "" : `<button type="button" class="enlace-boton" data-activo="${u.id}" data-valor="${!u.activo}">${u.activo ? "Desactivar" : "Activar"}</button>`}
      </td>
    </tr>`).join("");
};
$("form-usuario").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrar($("error-usuario"), "");
  $("b-usuario").disabled = true;
  try {
    const d = await enviarJSON("/api/admin/usuarios", { nombre: $("u-nombre").value, correo: $("u-correo").value, rol: $("u-rol").value });
    mostrarEnlace(d.usuario.correo, d.token, d.horas);
    e.target.reset();
    cargadores.usuarios();
  } catch (err) { mostrar($("error-usuario"), err.message); }
  finally { $("b-usuario").disabled = false; }
});
$("lista-usuarios").addEventListener("change", async (e) => {
  const s = e.target.closest("[data-rol]");
  if (!s) return;
  try { await enviarJSON(`/api/admin/usuarios/${s.dataset.rol}`, { rol: s.value }); }
  catch (err) { alert(err.message); }
  cargadores.usuarios();
});
$("lista-usuarios").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  try {
    if (b.dataset.enlace) {
      const d = await api(`/api/admin/usuarios/${b.dataset.enlace}/enlace`, { method: "POST" });
      mostrarEnlace(b.dataset.correo, d.token, d.horas);
      $("enlace-generado").scrollIntoView({ block: "center" });
    } else if (b.dataset.activo) {
      await enviarJSON(`/api/admin/usuarios/${b.dataset.activo}`, { activo: b.dataset.valor === "true" });
    }
  } catch (err) { alert(err.message); }
  cargadores.usuarios();
});
$("b-copiar").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("enlace-valor").value); $("b-copiar").textContent = "Copiado"; }
  catch { $("enlace-valor").select(); }
  setTimeout(() => ($("b-copiar").textContent = "Copiar enlace"), 2000);
});

// Descarga de los ejemplos para reentrenar (solo administradores)
$("b-exportar").addEventListener("click", async () => {
  const r = await tributia.fetch("/api/admin/exportar-entrenamiento");
  if (!r.ok) { alert("No se pudo descargar el archivo."); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = "ejemplos_validados.jsonl";
  a.click();
});

// ---------------- Inicio ----------------
api("/api/estado").then((d) => {
  yo = d.usuario;
  if (!yo) { location.replace("login.html?volver=" + encodeURIComponent("panel.html" + location.hash)); return; }
  if (yo.rol === "usuario") { location.replace("index.html"); return; }
  $("quien").textContent = `${yo.nombre || yo.correo} · ${ROLES[yo.rol]}`;
  if (yo.rol === "administrador") document.querySelectorAll("[data-solo-admin]").forEach((x) => (x.hidden = false));
  ir();
  if (location.hash.slice(1) !== "evaluar") api("/api/panel/evaluar").then((p) => pintarPendientes(p.pendientes)).catch(() => {});
});
