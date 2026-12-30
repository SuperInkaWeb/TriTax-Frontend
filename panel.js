// Panel del especialista: fuentes, PDT 621/617, evaluación a ciegas, avance del modelo, reportes y usuarios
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
const esRevisor = () => yo?.rol === "revisor";
const preparaPDT = () => ["especialista", "administrador"].includes(yo?.rol);
const revisaPDT = () => ["revisor", "administrador"].includes(yo?.rol);
function ir() {
  const [base, sub] = location.hash.slice(1).split("/");
  let sec = base || (esRevisor() ? "pdt" : "fuentes");
  if (sec === "usuarios" && yo?.rol !== "administrador") sec = "fuentes";
  if (esRevisor()) sec = "pdt";
  document.querySelectorAll("[data-panel]").forEach((s) => (s.hidden = s.dataset.panel !== sec));
  document.querySelectorAll("[data-seccion]").forEach((a) => a.setAttribute("aria-current", a.dataset.seccion === sec ? "page" : "false"));
  cargadores[sec]?.(sub);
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

// ---------------- PDT 621 y 617 ----------------
const soles = (n) => (n === null || n === undefined || n === "") ? "—"
  : Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COEFICIENTES = new Set(["173", "380", "315"]);
const NIVEL = { bloquea: "Bloquea", revisar: "Revisar", info: "Informativa" };
const EFECTO = { espera: "No entra hasta decidir", excluye: "Sale del cálculo salvo que decidas incluirla", suma: "Entra al cálculo" };
const BOTON_DECISION = { incluir: "Incluir en el cálculo", excluir: "Excluir", conforme: "Conforme" };
const VEREDICTO = {
  correcta: { texto: "Correcta", clase: "veredicto-ok" },
  con_errores: { texto: "Con errores", clase: "veredicto-error" },
  por_revisar: { texto: "Por revisar", clase: "veredicto-revisar" },
  con_hallazgos: { texto: "Con hallazgos", clase: "veredicto-revisar" },
  calculada: { texto: "Solo cálculo", clase: "" },
};
const chipVeredicto = (v) => v ? `<span class="veredicto ${VEREDICTO[v.estado]?.clase || ""}">${esc(VEREDICTO[v.estado]?.texto || v.estado)}${v.errores ? ` · ${v.errores}` : ""}</span>` : "—";
$("ver-descartadas").addEventListener("change", () => cargadores.pdt());
const ESTADO_CLASE = { borrador: "", en_revision: "estado-revision", observada: "estado-observada", aprobada: "estado-aprobada", reemplazada: "estado-reemplazada", descartada: "estado-reemplazada" };
let pdtActual = null;
let pdtFiltro = "pendientes";
let pdtComp = "errores";
let pdtEnviando = false;
const CATEGORIAS_OBS = ["Cifra mal calculada o mal copiada", "Falta sustento o documento", "Criterio o norma aplicada",
  "Saldos del mes anterior o antecedentes", "Datos del contribuyente o del periodo", "Otro"];

function contarPDT(lista) {
  const n = lista.filter((d) => (revisaPDT() ? d.estado === "en_revision" : d.estado === "observada")).length;
  $("contador-pdt").textContent = n;
  $("contador-pdt").hidden = !n;
}
async function descargar(url, nombre) {
  const r = await tributia.fetch(url);
  if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.detail || "No se pudo descargar el archivo."); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

cargadores.pdt = async (sub) => {
  if (sub) { $("pdt-inicio").hidden = true; $("pdt-detalle").hidden = false; return abrirPDT(Number(sub)); }
  pdtActual = null;
  $("pdt-inicio").hidden = false; $("pdt-detalle").hidden = true;
  const d = await api(`/api/pdt/declaraciones${$("ver-descartadas").checked ? "?descartadas=true" : ""}`);
  contarPDT(d.declaraciones);
  $("pdt-vacio").hidden = d.declaraciones.length > 0;
  $("lista-pdt").innerHTML = d.declaraciones.map((x) => `
    <tr class="${["reemplazada", "descartada"].includes(x.estado) ? "retirada" : ""}">
      <td><a href="#pdt/${x.id}">${esc(x.razon_social || "Sin razón social")}</a><br><small>RUC ${esc(x.ruc)}</small></td>
      <td>${esc(x.periodo)}</td><td>${esc(x.alcance_nombre || "621 y 617")}</td><td>${chipVeredicto(x.veredicto)}</td><td>${x.version}<br><small>${esc(x.tipo_declaracion)}</small></td>
      <td><span class="estado ${ESTADO_CLASE[x.estado] || ""}">${esc(x.estado_nombre)}</span></td>
      <td>${x.pendientes ? `<b>${x.pendientes}</b>${x.bloqueantes ? ` <small>(${x.bloqueantes} bloquean)</small>` : ""}` : "—"}</td>
      <td class="num">${soles(x.resumen.igv_a_pagar)}</td><td class="num">${soles(x.resumen.renta_a_pagar)}</td>
      <td class="num">${soles(x.resumen.f617_a_pagar)}</td>
      <td>${esc(x.preparado_nombre || "—")}</td><td>${fecha(x.actualizado)}</td>
    </tr>`).join("");
};

document.querySelectorAll("[data-plantilla]").forEach((b) => b.addEventListener("click", () =>
  descargar(`/api/pdt/plantilla?tipo=${b.dataset.plantilla}`,
    b.dataset.plantilla === "vacia" ? "Plantilla_PT_621_617.xlsx" : "Ejemplo_llenado_621_y_617.xlsx")));

// Saldos que deja el mes anterior aprobado (para que el especialista sepa qué se usará)
async function consultarAnterior() {
  const ruc = $("p-ruc").value.trim(), per = $("p-periodo").value;
  if (!/^\d{11}$/.test(ruc) || !per) { $("p-anterior").hidden = true; return; }
  try {
    const d = await api(`/api/pdt/anterior?ruc=${ruc}&periodo=${per}`);
    if (!d.periodo) { mostrar($("p-anterior"), "No hay un 621 aprobado del mes anterior en TributIA: completa los saldos si corresponde."); return; }
    const a = d.arrastre;
    mostrar($("p-anterior"), `El 621 aprobado de ${d.periodo} (versión ${d.version}) deja: saldo a favor de IGV ${soles(a.saldo_igv)}, ` +
      `percepciones ${soles(a.percepciones)}, retenciones ${soles(a.retenciones)}, saldo de Renta ${soles(a.saldo_renta)} e ITAN ${soles(a.itan)}. ` +
      "Si dejas esas casillas vacías se usan estos montos.");
  } catch { $("p-anterior").hidden = true; }
}
$("p-ruc").addEventListener("change", consultarAnterior);
$("p-periodo").addEventListener("change", consultarAnterior);

// Revisar varias declaraciones preparadas: una por archivo
$("form-revisar").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrar($("error-revisar"), "");
  const archivos = [...$("r-archivos").files];
  if (!archivos.length) return;
  if (archivos.length > 20) { mostrar($("error-revisar"), "Revisa como máximo 20 declaraciones a la vez."); return; }
  const pesado = archivos.find((a) => a.size > 15 * 1024 * 1024);
  if (pesado) { mostrar($("error-revisar"), `«${pesado.name}» pesa más de 15 MB.`); return; }
  const fd = new FormData();
  archivos.forEach((a) => fd.append("archivos", a));
  $("b-revisar").disabled = true; $("b-revisar").textContent = `Revisando ${archivos.length} declaración(es)…`;
  try {
    const d = await api("/api/pdt/revisar", { method: "POST", body: fd });
    pintarRevision(d.resultados);
    $("r-archivos").value = "";
    cargadores.pdt();
  } catch (err) { mostrar($("error-revisar"), err.message); }
  finally { $("b-revisar").disabled = false; $("b-revisar").textContent = "Revisar declaraciones"; }
});

function pintarRevision(lista) {
  const n = (k) => lista.filter((x) => x.veredicto?.estado === k).length;
  const fallidos = lista.filter((x) => x.error).length;
  $("resultado-revisar").innerHTML = `
    <p class="resumen-revision"><b>${lista.length}</b> revisada(s): <b>${n("correcta")}</b> correcta(s), <b>${n("con_errores")}</b> con errores,
      <b>${n("por_revisar")}</b> por revisar${fallidos ? `, <b>${fallidos}</b> no se pudieron leer` : ""}.</p>
    ${lista.map((x) => x.error ? `
      <article class="revision-archivo veredicto-borde-error"><h3>${esc(x.archivo)}</h3><p class="mensaje-error">${esc(x.error)}</p></article>` : `
      <article class="revision-archivo ${x.veredicto.estado === "correcta" ? "veredicto-borde-ok" : x.veredicto.estado === "con_errores" ? "veredicto-borde-error" : "veredicto-borde-revisar"}">
        <div class="revision-cabecera">
          <h3>${esc(x.razon_social || x.archivo)} <small>RUC ${esc(x.ruc)} · ${esc(x.periodo)} · ${esc(x.alcance_nombre)}</small></h3>
          ${chipVeredicto(x.veredicto)}
        </div>
        <p>${esc(x.veredicto.texto)}</p>
        ${x.errores.length ? `<div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Casilla mal declarada</th><th class="num">Declarado</th><th class="num">Correcto</th><th class="num">Diferencia</th></tr></thead><tbody>
          ${x.errores.map((c) => `<tr><td>${esc(c.concepto)}</td><td class="num">${soles(c.declarado)}</td><td class="num">${soles(c.calculado)}</td><td class="num diferencia">${soles(c.diferencia)}</td></tr>`).join("")}
        </tbody></table></div>` : ""}
        ${x.hallazgos.length ? `<p class="hallazgos"><b>Por qué:</b> ${x.hallazgos.map(esc).join(" · ")}</p>` : ""}
        <p><small>${esc(x.archivo)}</small> · <a href="#pdt/${x.id}">Ver el detalle y decidir</a></p>
      </article>`).join("")}`;
}

$("form-pdt").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrar($("error-pdt"), "");
  const archivos = [...$("p-archivos").files];
  if (!archivos.length) return;
  if (archivos.length > 6) { mostrar($("error-pdt"), "Sube como máximo 6 archivos."); return; }
  const pesado = archivos.find((a) => a.size > 15 * 1024 * 1024);
  if (pesado) { mostrar($("error-pdt"), `«${pesado.name}» pesa más de 15 MB.`); return; }
  const parametros = {};
  const boton = e.submitter?.dataset.alcance ? e.submitter : null;
  const alcance = boton?.dataset.alcance || "ambos";
  document.querySelectorAll("#p-datos [data-param]").forEach((i) => { if (i.value.trim()) parametros[i.dataset.param] = i.value.trim(); });
  if ($("p-suspension").checked) parametros.suspension = true;
  const datos = { alcance, ruc: $("p-ruc").value.trim(), razon_social: $("p-razon").value.trim(), periodo: $("p-periodo").value,
    regimen: $("p-regimen").value, tipo_declaracion: $("p-tipo").value, parametros };
  const fd = new FormData();
  archivos.forEach((a) => fd.append("archivos", a));
  fd.append("datos", JSON.stringify(datos));
  const botones = [...document.querySelectorAll("#b-pdt button")];
  const texto = boton?.textContent;
  botones.forEach((b) => { b.disabled = true; });
  if (boton) boton.textContent = "Leyendo y calculando…";
  try {
    const d = await api("/api/pdt/declaraciones", { method: "POST", body: fd });
    $("form-pdt").reset(); $("p-anterior").hidden = true;
    location.hash = `#pdt/${d.id}`;
  } catch (err) { mostrar($("error-pdt"), err.message); }
  finally { botones.forEach((b) => { b.disabled = false; }); if (boton) boton.textContent = texto; }
});

const r0 = () => pdtActual?.resultado || {};
async function abrirPDT(id) {
  pdtEnviando = false;
  try { pdtActual = await api(`/api/pdt/declaraciones/${id}`); }
  catch (err) { $("pdt-detalle").innerHTML = `<p class="mensaje-error">${esc(err.message)}</p><p><a href="#pdt">Volver a las declaraciones</a></p>`; return; }
  pintarPDT();
}

function pintarPDT() {
  const d = pdtActual, r = d.resultado, res = r.resumen;
  const editable = preparaPDT() && ["borrador", "observada"].includes(d.estado);
  const puedeRevisar = revisaPDT() && d.estado === "en_revision" && d.preparado_por !== yo.id;
  const alertas = r.alertas.filter((a) => pdtFiltro === "todas" || (a.nivel !== "info" && !a.decision));
  const saldoIgv = res.saldo_a_favor_igv > 0;
  const alcance = d.alcance || "ambos", con621 = alcance !== "617", con617 = alcance !== "621";
  $("pdt-detalle").innerHTML = `
    <p><a href="#pdt">← Todas las declaraciones</a></p>
    <header class="pdt-cabecera">
      <div>
        <h1>${esc(d.razon_social || "Contribuyente")} <small>RUC ${esc(d.ruc)}</small></h1>
        <p class="pdt-meta"><span class="estado ${ESTADO_CLASE[d.estado] || ""}">${esc(d.estado_nombre)}</span>
          <b>${esc(d.alcance_nombre || "621 y 617")}</b> · Periodo <b>${esc(d.periodo)}</b> · Versión ${d.version} · ${esc(d.tipo_declaracion)} · Régimen ${esc(r.regimen)}
          · Preparó ${esc(d.preparado_nombre || "—")}${d.revisado_nombre ? ` · Revisó ${esc(d.revisado_nombre)}` : ""}</p>
      </div>
      <div class="pdt-botones">
        <button type="button" class="boton-secundario" id="b-pdt-llenada" title="Las hojas Formulario 621 y 617 llenadas con estas cifras, listas para copiar en SUNAT">Descargar declaración llenada</button>
        <button type="button" class="boton-secundario" id="b-pdt-excel">Papel de trabajo (Excel)</button>
        ${editable ? `<button type="button" class="boton-secundario" id="b-descartar" title="La saca de la lista; queda guardada y se puede recuperar">Descartar</button>` : ""}
        ${editable ? `<button type="button" class="boton-primario boton-auto" id="b-pdt-enviar" ${r.pendientes ? "disabled" : ""}>Enviar a revisión</button>` : ""}
      </div>
    </header>
    ${r.veredicto && r.veredicto.estado !== "calculada" ? `<div class="banner-veredicto ${VEREDICTO[r.veredicto.estado]?.clase || ""}">
      <strong>${esc(VEREDICTO[r.veredicto.estado]?.texto || "")}</strong><span>${esc(r.veredicto.texto)}</span>
      ${r.veredicto.comparadas ? (d.confirmacion && d.confirmacion.fecha ? `<p class="confirmacion-hecha">${d.confirmacion.acierto ? "✓ TributIA acertó" : "✗ TributIA se equivocó"}, según ${esc(d.confirmacion.usuario)} (${fecha(d.confirmacion.fecha)})${d.confirmacion.comentario ? `: ${esc(d.confirmacion.comentario)}` : "."}
          <button type="button" class="enlace-boton" id="b-reconfirmar">Cambiar</button></p>` : `
        <div class="confirmar-resultado">
          <span>¿TributIA acertó con este resultado? <small>(se usa para medir su avance)</small></span>
          <input id="conf-comentario" maxlength="2000" placeholder="Comentario (obligatorio si se equivocó)">
          <button type="button" class="boton-secundario" data-acierto="si">Sí, acertó</button>
          <button type="button" class="boton-secundario" data-acierto="no">No, se equivocó</button>
          <p class="mensaje-error" id="error-confirmar" role="alert" hidden></p>
        </div>`) : ""}</div>` : ""}
    ${editable && pdtEnviando && !r.pendientes ? `
      <div class="tarjeta autorrevision" id="caja-autorrevision">
        <h2>Autorrevisión antes de enviar</h2>
        <p>Así se evitan las observaciones más comunes. ${r.veredicto && r.veredicto.comparadas ? `Resultado de TributIA: <b>${esc(VEREDICTO[r.veredicto.estado]?.texto || "")}</b>.` : ""}
          ${r.alertas.some((a) => a.codigo === "DECL") ? ` Hay ${r.alertas.filter((a) => a.codigo === "DECL").length} casilla(s) declaradas distinto de lo que sale de los papeles de trabajo: lo recomendable es <b>presentar la declaración llenada por TributIA</b>.` : ""}</p>
        <label class="casilla"><input type="checkbox" data-auto="alertas"> Revisé cada alerta decidida y su sustento.</label>
        <label class="casilla"><input type="checkbox" data-auto="cifras"> Las cifras a presentar son las de la <button type="button" class="enlace-boton" id="b-pdt-llenada-2">declaración llenada por TributIA</button> (o coinciden con ella).</label>
        <label class="casilla"><input type="checkbox" data-auto="saldos"> Revisé los saldos del mes anterior, el coeficiente de Renta y los pagos previos.</label>
        <p class="mensaje-error" id="error-autorrevision" role="alert" hidden></p>
        <div class="acciones-caso"><button type="button" class="boton-primario boton-auto" id="b-confirmar-envio">Confirmar y enviar a revisión</button>
          <button type="button" class="boton-secundario" id="b-cancelar-envio">Cancelar</button></div>
      </div>` : ""}
    ${editable && r.pendientes ? `<p class="aviso">Faltan decidir <b>${r.pendientes}</b> alerta(s) antes de enviar a revisión${r.bloqueantes ? `; ${r.bloqueantes} detienen una cifra` : ""}.</p>` : ""}
    ${d.estado === "observada" && d.nota_revision ? `<div class="aviso aviso-observacion"><b>${d.devuelta_por_ia ? "Devuelta por TributIA (revisión automática)" : "Observación del revisor"}${d.categoria_observacion ? ` · ${esc(d.categoria_observacion)}` : ""}:</b>
      <div class="texto-observacion">${esc(d.nota_revision)}</div>
      ${d.devuelta_por_ia ? `<small>Corrige lo indicado (por ejemplo, completa los sustentos con «Deshacer» y vuelve a decidir) y envía otra vez.</small>` : ""}</div>` : ""}
    ${d.estado === "aprobada" ? `<p class="aviso aviso-ok">Aprobada el ${fecha(d.aprobado_en)} por ${esc(d.revisado_nombre)}${d.nota_revision ? `: ${esc(d.nota_revision)}` : "."} Ya no se puede modificar; una corrección se sube como versión nueva.</p>` : ""}
    ${d.estado === "reemplazada" ? `<p class="aviso">Esta versión fue reemplazada por otra más reciente del mismo periodo.</p>` : ""}
    ${d.estado === "descartada" ? `<p class="aviso">Esta declaración fue descartada: no aparece en la lista ni cuenta en el avance. Sigue guardada con su bitácora.
      ${preparaPDT() ? `<button type="button" class="enlace-boton" id="b-recuperar">Recuperarla</button>` : ""}</p>` : ""}
    ${puedeRevisar ? `
      <div class="tarjeta revision">
        <h2>Revisión</h2>
        ${d.revision_ia && d.revision_ia.recomendacion ? `
        <div class="revision-ia rec-${d.revision_ia.recomendacion}">
          <p><b>Revisión de TributIA:</b> ${{ aprobar: "recomienda aprobar", revisar: "mira estos puntos antes de aprobar", devolver: "encontró errores" }[d.revision_ia.recomendacion]}. ${esc(d.revision_ia.resumen)}</p>
          ${d.revision_ia.hallazgos.length ? `<ul>${d.revision_ia.hallazgos.map((x) => `<li><b>${x.nivel === "error" ? "Error" : "Revisar"}:</b> ${esc(x.titulo)}. <small>${esc(x.detalle)}</small></li>`).join("")}</ul>
          <div class="acciones-caso"><button type="button" class="boton-secundario" id="b-usar-sugerida">Usar la observación sugerida</button>
            <button type="button" class="boton-secundario" id="b-redactar-ia">Redactar la observación con la IA</button></div>` : ""}
          <small>La decisión final es tuya: lo que decidas se compara con esta recomendación para medir si TributIA podría revisar sola.</small>
        </div>` : ""}
        <div class="campo"><label for="rev-categoria">Tipo de observación <small>(obligatorio para observar)</small></label>
          <select id="rev-categoria"><option value="">Elige…</option>${CATEGORIAS_OBS.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
        <div class="campo"><label for="rev-comentario">Comentario <small>(obligatorio para observar)</small></label><textarea id="rev-comentario" rows="2" maxlength="2000"></textarea></div>
        <p class="mensaje-error" id="error-revision" role="alert" hidden></p>
        <div class="acciones-caso"><button type="button" class="boton-primario boton-auto" id="b-aprobar">Aprobar</button>
          <button type="button" class="boton-secundario" id="b-observar">Observar y devolver</button></div>
      </div>` : ""}
    ${revisaPDT() && d.estado === "en_revision" && d.preparado_por === yo.id ? `<p class="aviso">Tú preparaste esta declaración: debe aprobarla otra persona.</p>` : ""}

    <div class="cifras">
      ${con621 ? `<div class="cifra-panel"><strong>${soles(saldoIgv ? res.saldo_a_favor_igv : res.igv_a_pagar)}</strong><span>${saldoIgv ? "Saldo a favor de IGV" : "IGV a pagar (189)"}</span></div>
      <div class="cifra-panel"><strong>${soles(res.renta_a_pagar)}</strong><span>Renta a pagar (307)</span></div>` : ""}
      ${con617 ? `<div class="cifra-panel"><strong>${soles(res.f617_a_pagar)}</strong><span>617 a pagar</span></div>` : ""}
      <div class="cifra-panel"><strong>${r.pendientes}</strong><span>Alertas por decidir</span></div>
    </div>
    ${d.avisos.length ? `<details class="pdt-avisos"><summary>Lo que se leyó de los archivos</summary><ul>${d.avisos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : ""}

    <h2 class="subtitulo">Alertas</h2>
    <div class="filtro-alertas" role="group" aria-label="Filtro de alertas">
      <button type="button" data-filtro="pendientes" aria-pressed="${pdtFiltro === "pendientes"}">Por decidir (${r.pendientes})</button>
      <button type="button" data-filtro="todas" aria-pressed="${pdtFiltro === "todas"}">Todas (${r.alertas.length})</button>
    </div>
    <div id="lista-alertas">${alertas.map((a) => tarjetaAlerta(a, editable)).join("") ||
      `<p class="vacio-panel">${r.alertas.length ? "No quedan alertas por decidir." : "Sin alertas: todas las cifras pasaron las validaciones."}</p>`}</div>

    ${con621 ? `<h2 class="subtitulo">Formulario 621</h2>
    ${tabla621(r.filas_621)}` : ""}

    ${con617 ? `<h2 class="subtitulo">Formulario 617</h2>
    ${tabla617(r.formulario_617)}` : ""}

    ${r.cuadres.length ? `<h2 class="subtitulo">${r.cuadres[0].casilla ? "Comparación con la declaración preparada" : "Cuadre con el PDT presentado"}</h2>
      ${r.cuadres[0].casilla ? `<div class="filtro-alertas" role="group" aria-label="Filtro de la comparación">
        <button type="button" data-comp="errores" aria-pressed="${pdtComp === "errores"}">Solo diferencias (${r.cuadres.filter((c) => c.error).length})</button>
        <button type="button" data-comp="todas" aria-pressed="${pdtComp === "todas"}">Todas las casillas (${r.cuadres.length})</button></div>` : ""}
      <div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Concepto</th><th class="num">Calculado</th><th class="num">Declarado</th><th class="num">Diferencia</th><th>Resultado</th></tr></thead>
      <tbody>${r.cuadres.filter((c) => !c.casilla || pdtComp === "todas" || c.error).map((c) => {
        const error = c.error ?? Math.abs(c.diferencia) > 1;
        return `<tr class="${error ? "" : "cero"}"><td>${esc(c.concepto)}${c.origen && error ? `<br><small>${esc(c.origen)}</small>` : ""}</td><td class="num">${soles(c.calculado)}</td><td class="num">${soles(c.presentado)}</td>
        <td class="num ${error ? "diferencia" : ""}">${soles(c.diferencia)}</td><td>${!error ? "Coincide" : c.consecuencia ? "Arrastra otra diferencia" : "<b>Error</b>"}</td></tr>`; }).join("") ||
        `<tr><td colspan="5">Todas las casillas coinciden.</td></tr>`}</tbody></table></div>` : ""}

    <h2 class="subtitulo">Pasa al mes siguiente</h2>
    <ul class="lista-simple">
      <li>Saldo a favor de IGV: <b>${soles(r.arrastre.saldo_igv)}</b></li>
      <li>Percepciones no aplicadas: <b>${soles(r.arrastre.percepciones)}</b> · Retenciones no aplicadas: <b>${soles(r.arrastre.retenciones)}</b></li>
      <li>Saldo a favor de Renta por aplicar: <b>${soles(r.arrastre.saldo_renta)}</b> · ITAN por aplicar: <b>${soles(r.arrastre.itan)}</b></li>
    </ul>

    <h2 class="subtitulo">Archivos y bitácora</h2>
    <ul class="lista-simple">${d.archivos.map((a) => `<li><button type="button" class="enlace-boton" data-archivo="${a.id}" data-nombre="${esc(a.nombre)}">${esc(a.nombre)}</button> <small>${(a.bytes / 1024).toFixed(0)} KB</small></li>`).join("")}</ul>
    <ol class="bitacora">${d.bitacora.map((b) => `<li><small>${fecha(b.fecha)} · ${esc(b.usuario || "—")}</small>
      <b>${esc({ carga: "Carga", decision: "Decisión", envio: "Envío a revisión", aprobacion: "Aprobación", observacion: "Observación", consulta_ia: "Consulta al agente", aviso: "Aviso", devolucion_ia: "Devuelta por TributIA", descarte: "Descartada", recuperacion: "Recuperada", confirmacion: "Confirmación del resultado" }[b.accion] || b.accion)}</b>
      ${b.alerta ? `<span>${esc(b.alerta)}</span>` : ""}<span>${esc(b.detalle)}</span></li>`).join("")}</ol>`;
}

function tarjetaAlerta(a, editable) {
  const dec = a.decision;
  const ubicacion = [a.hoja, a.fila ? `fila ${a.fila}` : "", a.comprobante].filter(Boolean).join(" · ");
  return `<article class="alerta-pdt nivel-${a.nivel}" data-alerta="${esc(a.id)}">
    <header><span class="nivel">${NIVEL[a.nivel]}</span> <code>${esc(a.codigo)}</code>${a.regla ? ` <small>regla ${esc(a.regla)}</small>` : ""}
      <h3>${esc(a.titulo)}</h3></header>
    ${a.detalle ? `<p>${esc(a.detalle)}</p>` : ""}
    <p class="alerta-meta">${ubicacion ? esc(ubicacion) : "Declaración"}${a.importe !== null && a.importe !== undefined ? ` · S/ ${soles(a.importe)}` : ""}
      ${a.nivel !== "info" && a.efecto !== "suma" && !dec ? ` · <b>${EFECTO[a.efecto]}</b>` : ""}</p>
    ${dec ? `<p class="decision-tomada"><b>${esc(BOTON_DECISION[dec.decision] || dec.decision)}</b> — ${esc(dec.comentario)} <small>(${esc(dec.usuario || "")}, ${fecha(dec.fecha)})</small>
      ${editable ? `<button type="button" class="enlace-boton" data-deshacer>Deshacer</button>` : ""}</p>` : ""}
    ${editable && !dec && a.opciones.length ? `
      <div class="decidir">
        <label class="oculto" for="sus-${esc(a.id)}">Sustento de la decisión</label>
        <input type="text" id="sus-${esc(a.id)}" maxlength="2000" placeholder="Sustento de la decisión (queda en la bitácora)">
        ${a.opciones.map((o) => `<button type="button" class="${o === "excluir" ? "boton-secundario" : "boton-primario boton-auto"}" data-decision="${o}">${BOTON_DECISION[o]}</button>`).join("")}
      </div>` : ""}
    ${a.consulta ? `<div class="explicacion">${a.explicacion
      ? `<details><summary>Explicación del agente (${esc(a.explicacion.modelo)})</summary><div class="texto-respuesta">${formato(a.explicacion.texto)}</div></details>`
      : `<button type="button" class="enlace-boton" data-explicar>Explicar con TributIA (norma y fuentes)</button>`}</div>` : ""}
  </article>`;
}

function tabla621(filas) {
  let html = "", seccion = "";
  for (const f of filas) {
    if (f.seccion !== seccion) { seccion = f.seccion; html += `<tr class="seccion"><th colspan="4">${esc(seccion)}</th></tr>`; }
    const valor = COEFICIENTES.has(f.casilla) ? Number(f.valor).toFixed(4) : soles(f.valor);
    const total = ["131", "178", "189", "307"].includes(f.casilla);
    html += `<tr class="${total ? "total" : ""} ${!f.valor && !total ? "cero" : ""}"><td><b>${f.casilla}</b></td><td>${esc(f.concepto)}</td><td class="num">${valor}</td><td><small>${esc(f.origen)}</small></td></tr>`;
  }
  return `<div class="tabla-envoltura"><table class="tabla-panel tabla-621"><thead><tr><th>Casilla</th><th>Concepto</th><th class="num">Importe</th><th>De dónde sale</th></tr></thead><tbody>${html}</tbody></table></div>`;
}

function tabla617(f) {
  return `<div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Rubro</th><th class="num">Base</th><th class="num">Retención</th><th>Papel</th></tr></thead><tbody>
    ${f.rubros.map((x) => `<tr class="${x.retencion ? "" : "cero"}"><td>${esc(x.rubro)}</td><td class="num">${soles(x.base)}</td><td class="num">${soles(x.retencion)}</td><td>${esc(x.pt)}</td></tr>`).join("")}
    <tr class="total"><td>Total retenido</td><td></td><td class="num">${soles(f.total_retenido)}</td><td></td></tr>
    <tr><td>Pagos previos · Interés</td><td></td><td class="num">${soles(f.pagos_previos)} · ${soles(f.interes)}</td><td></td></tr>
    <tr class="total"><td>Importe a pagar</td><td></td><td class="num">${soles(f.importe_a_pagar)}</td><td></td></tr>
  </tbody></table></div>
  ${f.no_domiciliados.length ? `<details class="pdt-avisos"><summary>Detalle de no domiciliados (${f.no_domiciliados.length})</summary>
    <div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Factura</th><th>País</th><th>Tipo de renta</th><th class="num">Importe S/</th><th class="num">Tasa</th><th class="num">Retención</th><th class="num">IGV pagado (1662)</th><th>Sustento</th></tr></thead><tbody>
    ${f.no_domiciliados.map((n) => `<tr class="${n.incluida ? "" : "retirada"}"><td>${esc(n.factura)}</td><td>${esc(n.pais)}</td><td>${esc(n.tipo_renta)}</td>
      <td class="num">${soles(n.importe_soles)}</td><td class="num">${n.tasa_aplicada != null ? (n.tasa_aplicada * 100).toFixed(2) + " %" : "—"}</td>
      <td class="num">${soles(n.retencion)}</td><td class="num">${soles(n.igv_pagado)}</td><td><small>${esc(n.nota || n.motivo || "")}${n.incluida ? "" : " · no entra todavía"}</small></td></tr>`).join("")}
    </tbody></table></div></details>` : ""}
  <p class="nota-cifras">${esc(f.nota_casillas)} El IGV de no domiciliados (FV 1662, código 1041: S/ ${soles(f.igv_1041)}) no va en el 617: entra como crédito en las casillas 107/108 del 621.</p>`;
}

$("pdt-detalle").addEventListener("click", async (e) => {
  const d = pdtActual;
  if (!d) return;
  const f = e.target.closest("[data-filtro]");
  if (f) { pdtFiltro = f.dataset.filtro; pintarPDT(); return; }
  if (e.target.id === "b-reconfirmar") { pdtActual.confirmacion = {}; pintarPDT(); return; }
  const conf = e.target.closest("[data-acierto]");
  if (conf) {
    try {
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/confirmar`, { acierto: conf.dataset.acierto === "si", comentario: $("conf-comentario").value });
      pintarPDT();
    } catch (err) { mostrar($("error-confirmar"), err.message); }
    return;
  }
  const comp = e.target.closest("[data-comp]");
  if (comp) { pdtComp = comp.dataset.comp; pintarPDT(); return; }
  if (e.target.id === "b-pdt-llenada" || e.target.id === "b-pdt-llenada-2") {
    if (r0().pendientes && !confirm(`Quedan ${r0().pendientes} alerta(s) por decidir: las cifras pueden cambiar cuando las decidas. ¿Descargar igual?`)) return;
    return descargar(`/api/pdt/declaraciones/${d.id}/llenada`, `Declaracion_${d.ruc}_${d.periodo}_llenada_por_TributIA.xlsx`);
  }
  if (e.target.id === "b-cancelar-envio") { pdtEnviando = false; pintarPDT(); return; }
  if (e.target.id === "b-pdt-excel") return descargar(`/api/pdt/declaraciones/${d.id}/excel`,
    `PDT_${{ "621": "621", "617": "617" }[d.alcance] || "621_617"}_${d.ruc}_${d.periodo}_v${d.version}.xlsx`);
  const arch = e.target.closest("[data-archivo]");
  if (arch) return descargar(`/api/pdt/declaraciones/${d.id}/archivos/${arch.dataset.archivo}`, arch.dataset.nombre);
  const tarjeta = e.target.closest("[data-alerta]");
  try {
    if (e.target.id === "b-descartar") {
      const motivo = prompt("¿Por qué descartas esta declaración? (queda en la bitácora; se puede recuperar)");
      if (motivo === null) return;
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/descartar`, { comentario: motivo });
    } else if (e.target.id === "b-usar-sugerida" || e.target.id === "b-redactar-ia") {
      let s = d.revision_ia.borrador;
      if (e.target.id === "b-redactar-ia") {
        e.target.disabled = true; e.target.textContent = "La IA está redactando…";
        try { s = await enviarJSON(`/api/pdt/declaraciones/${d.id}/revision-ia/redactar`, {}); }
        finally { e.target.disabled = false; e.target.textContent = "Redactar la observación con la IA"; }
      }
      $("rev-categoria").value = s.categoria || ""; $("rev-comentario").value = s.comentario || "";
      $("rev-comentario").rows = 6; $("rev-comentario").focus();
      return;
    } else if (e.target.id === "b-recuperar") {
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/recuperar`, {});
    } else if (e.target.id === "b-pdt-enviar") {
      pdtEnviando = true; pintarPDT();
      $("caja-autorrevision")?.scrollIntoView({ block: "center" });
      return;
    } else if (e.target.id === "b-confirmar-envio") {
      const marcas = {};
      document.querySelectorAll("[data-auto]").forEach((c) => { marcas[c.dataset.auto] = c.checked; });
      if (!Object.values(marcas).every(Boolean)) { mostrar($("error-autorrevision"), "Marca las tres casillas: confirman que revisaste antes de enviar."); return; }
      try { pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/enviar`, marcas); }
      catch (err) { mostrar($("error-autorrevision"), err.message); return; }
      pdtEnviando = false;
      if (pdtActual.estado === "observada") alert("TributIA revisó la declaración y la devolvió: encontró errores que el revisor también observaría. Mira el detalle arriba.");
    } else if (e.target.id === "b-aprobar" || e.target.id === "b-observar") {
      const aprobar = e.target.id === "b-aprobar";
      if (aprobar && !confirm("¿Aprobar la declaración? Quedará cerrada y sus saldos pasarán al mes siguiente.")) return;
      e.target.disabled = true;
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/${aprobar ? "aprobar" : "observar"}`,
        { comentario: $("rev-comentario").value, categoria: $("rev-categoria").value });
    } else if (tarjeta && e.target.dataset.decision) {
      const sustento = tarjeta.querySelector("input[type=text]").value.trim();
      if (sustento.length < 5) { alert("Escribe el sustento de la decisión: queda en la bitácora."); tarjeta.querySelector("input[type=text]").focus(); return; }
      e.target.disabled = true;
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/decision`, { alerta: tarjeta.dataset.alerta, decision: e.target.dataset.decision, comentario: sustento });
    } else if (tarjeta && e.target.hasAttribute("data-deshacer")) {
      pdtActual = await enviarJSON(`/api/pdt/declaraciones/${d.id}/decision`, { alerta: tarjeta.dataset.alerta, decision: "deshacer", comentario: "" });
    } else if (tarjeta && e.target.hasAttribute("data-explicar")) {
      e.target.disabled = true; e.target.textContent = "El agente está buscando en la memoria…";
      await enviarJSON(`/api/pdt/declaraciones/${d.id}/explicar`, { alerta: tarjeta.dataset.alerta });
      pdtActual = await api(`/api/pdt/declaraciones/${d.id}`);
      pintarPDT();
      const abierto = document.querySelector(`[data-alerta="${CSS.escape(tarjeta.dataset.alerta)}"] details`);
      if (abierto) abierto.open = true;
      return;
    } else return;
    pintarPDT();
  } catch (err) {
    const caja = $("error-revision");
    if (caja && (e.target.id === "b-aprobar" || e.target.id === "b-observar")) { mostrar(caja, err.message); e.target.disabled = false; }
    else { alert(err.message); pdtActual = await api(`/api/pdt/declaraciones/${d.id}`).catch(() => d); pintarPDT(); }
  }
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
async function cargarAvancePDT() {
  const d = await api("/api/pdt/avance");
  const h = d.control.historial, u = h[0], rv = d.revisiones;
  const actualizada = u && u.version_reglas === d.control.version_actual;
  $("pdt-cifras").innerHTML = [
    [u ? `${u.porcentaje} %` : "—", u ? `Prueba de control: ${u.aciertos} de ${u.total} pruebas` : "Prueba de control: aún no se corre"],
    [rv.acierto != null ? `${rv.acierto} %` : "—", rv.confirmadas ? `Acierto confirmado por especialistas (${rv.aciertos} de ${rv.confirmadas})` : "Acierto confirmado por especialistas: sin confirmaciones aún"],
    [rv.revisadas, "Declaraciones preparadas revisadas"],
    [rv.por_estado.con_errores || 0, "Con errores detectados"],
  ].map(([v, e]) => `<div class="cifra-panel"><strong>${esc(String(v))}</strong><span>${esc(e)}</span></div>`).join("") +
    (u ? `<p class="nota-cifras">Última prueba: ${fecha(u.fecha)} · ${esc(u.origen)} · reglas ${esc(u.version_reglas)}${actualizada ? "" : " · <b>las reglas cambiaron desde entonces: córrela de nuevo</b>"}.</p>` : "");
  const grupos = u ? `<div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Grupo de pruebas</th><th>Qué comprueba</th><th class="num">Aciertos</th><th></th></tr></thead><tbody>
    ${u.grupos.map((g) => `<tr><td><b>${esc(g.nombre)}</b></td><td>${esc(g.descripcion)}</td><td class="num">${g.aciertos} de ${g.total}</td><td>${barra(100 * g.aciertos / (g.total || 1), "propio")}</td></tr>`).join("")}
  </tbody></table></div>
  ${u.fallas.length ? `<details class="pdt-avisos" open><summary>Pruebas que fallaron (${u.fallas.length})</summary><ul>${u.fallas.map((f) => `<li><b>${esc(f.grupo)}</b> · ${esc(f.prueba)}: ${esc(f.detalle)}</li>`).join("")}</ul></details>` : `<p class="aviso aviso-ok">Pasaron todas las pruebas de control.</p>`}` : "";
  const historial = h.length ? `<h3>Historial de la prueba de control</h3><div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Fecha</th><th>Reglas</th><th>Cómo se corrió</th><th class="num">Aciertos</th><th class="num">%</th></tr></thead><tbody>
    ${h.map((c) => `<tr><td>${fecha(c.fecha)}</td><td>${esc(c.version_reglas)}</td><td>${esc(c.origen)}</td><td class="num">${c.aciertos} de ${c.total}</td><td class="num"><b>${c.porcentaje}</b></td></tr>`).join("")}
  </tbody></table></div>` : "";
  const meses = rv.por_mes.length ? `<h3>Declaraciones reales por mes</h3><div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Mes</th><th class="num">Revisadas</th><th class="num">Con errores</th><th class="num">Confirmadas</th><th class="num">Acierto</th></tr></thead><tbody>
    ${rv.por_mes.map((m) => `<tr><td>${esc(m.mes)}</td><td class="num">${m.revisadas}</td><td class="num">${m.con_errores}</td><td class="num">${m.confirmadas}</td><td class="num">${m.acierto != null ? `<b>${m.acierto} %</b>` : "—"}</td></tr>`).join("")}
  </tbody></table></div>` : `<p class="vacio-panel">Aún no hay declaraciones preparadas revisadas. Súbelas en PDT 621 / 617 → Revisar declaraciones.</p>`;
  const lista = (t, xs) => xs.length ? `<div><h3>${t}</h3><ul class="lista-simple">${xs.map((x) => `<li>${esc(x.nombre)}: <b>${x.n}</b></li>`).join("")}</ul></div>` : "";
  const fallos = rv.fallos.length ? `<h3>Dónde se equivocó según los especialistas</h3><ul class="lista-simple">${rv.fallos.map((f) => `<li><a href="#pdt/${f.id}">${esc(f.periodo)}</a> · ${esc(f.usuario)}: ${esc(f.comentario)}</li>`).join("")}</ul>` : "";
  const o = d.observaciones;
  const obs = `<h3>Observaciones del revisor</h3>
    <div class="cifras cifras-chicas">
      <div class="cifra-panel"><strong>${o.tasa_primera != null ? `${o.tasa_primera} %` : "—"}</strong><span>Aprobadas a la primera (${o.aprobadas_primera} de ${o.aprobadas})</span></div>
      <div class="cifra-panel"><strong>${o.total}</strong><span>Observaciones en total</span></div>
      <div class="cifra-panel"><strong>${o.observadas}</strong><span>Declaraciones observadas al menos una vez (de ${o.enviadas} enviadas)</span></div>
    </div>
    ${o.por_mes.length ? `<div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>Mes</th><th class="num">Envíos a revisión</th><th class="num">Observaciones</th><th class="num">Aprobadas</th></tr></thead><tbody>
      ${o.por_mes.map((m) => `<tr><td>${esc(m.mes)}</td><td class="num">${m.envios}</td><td class="num">${m.observaciones}</td><td class="num">${m.aprobadas}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${lista("Qué se observa más", o.por_categoria) || `<p class="vacio-panel">Aún no hay observaciones del revisor.</p>`}`;
  const au = d.automatizacion, mt = au.matriz;
  const auto = `<h3>¿Puede TributIA revisar sola?</h3>
    <p class="intro">Al enviar a revisión, TributIA revisa primero: si hay errores la devuelve sola; si no, recomienda aprobar o señala qué mirar. Aquí se compara su recomendación con lo que decidió el revisor.</p>
    <div class="cifras cifras-chicas">
      <div class="cifra-panel"><strong>${au.coincidencia != null ? `${au.coincidencia} %` : "—"}</strong><span>Coincide con el revisor (${au.decisiones} de ${au.minimo} decisiones necesarias)</span></div>
      <div class="cifra-panel"><strong>${au.precision_aprobar != null ? `${au.precision_aprobar} %` : "—"}</strong><span>Cuando recomendó aprobar, el revisor aprobó</span></div>
      <div class="cifra-panel"><strong>${mt.aprobar_observada}</strong><span>Se le pasó algo (recomendó aprobar y el revisor observó)</span></div>
      <div class="cifra-panel"><strong>${au.devueltas_por_ia}</strong><span>Devueltas por TributIA antes de llegar al revisor</span></div>
    </div>
    <p class="aviso ${au.listo ? "aviso-ok" : ""}">${esc(au.texto)}</p>
    ${au.decisiones ? `<div class="tabla-envoltura"><table class="tabla-panel"><thead><tr><th>TributIA recomendó</th><th class="num">El revisor aprobó</th><th class="num">El revisor observó</th></tr></thead><tbody>
      <tr><td>Aprobar</td><td class="num"><b>${mt.aprobar_aprobada}</b> (coincide)</td><td class="num diferencia">${mt.aprobar_observada} (se le pasó)</td></tr>
      <tr><td>Mirar puntos antes de aprobar</td><td class="num">${mt.revisar_aprobada} (alerta de más)</td><td class="num"><b>${mt.revisar_observada}</b> (coincide)</td></tr>
    </tbody></table></div>` : ""}`;
  $("pdt-avance").innerHTML = grupos + auto + meses + obs + `<div class="dos-columnas">${lista("Casillas mal declaradas más frecuentes", d.casillas_frecuentes)}${lista("Hallazgos más frecuentes", d.hallazgos_frecuentes)}</div>` + fallos + historial;
}

$("b-control").addEventListener("click", async () => {
  $("b-control").disabled = true; $("control-estado").textContent = "Corriendo la prueba…";
  try {
    const r = await enviarJSON("/api/pdt/control", {});
    $("control-estado").textContent = `Listo: ${r.aciertos} de ${r.total} (${r.porcentaje} %).`;
    await cargarAvancePDT();
  } catch (err) { $("control-estado").textContent = err.message; }
  finally { $("b-control").disabled = false; }
});

cargadores.avance = async () => {
  cargarAvancePDT().catch((err) => { $("pdt-avance").innerHTML = `<p class="mensaje-error">${esc(err.message)}</p>`; });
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
const ROLES = { administrador: "Administrador", especialista: "Especialista", revisor: "Revisor", usuario: "Usuario" };
function mostrarEnlace(correo, token, horas) {
  $("enlace-valor").value = `${location.origin}/activar.html#${token}`;
  $("enlace-texto").textContent = `Enlace de activación para ${correo} (vence en ${horas} horas):`;
  $("enlace-generado").hidden = false;
}
function contarPedidos(usuarios) {
  const n = usuarios.filter((u) => u.solicitud).length;
  $("contador-usuarios").textContent = n;
  $("contador-usuarios").hidden = !n;
}
cargadores.usuarios = async () => {
  const d = await api("/api/admin/usuarios");
  contarPedidos(d.usuarios);
  $("lista-usuarios").innerHTML = d.usuarios.map((u) => `
    <tr class="${u.activo ? "" : "retirada"} ${u.solicitud ? "pide-clave" : ""}">
      <td>${esc(u.nombre || "—")}${u.solicitud ? `<br><small class="aviso-pedido">Pidió restablecer su contraseña · ${fecha(u.solicitud)}</small>` : ""}</td><td>${esc(u.correo)}</td>
      <td><select data-rol="${u.id}" aria-label="Rol de ${esc(u.correo)}">
        ${Object.entries(ROLES).map(([v, n]) => `<option value="${v}" ${u.rol === v ? "selected" : ""}>${n}</option>`).join("")}</select></td>
      <td>${!u.activo ? "Desactivada" : u.pendiente ? "Sin activar" : "Activa"}</td>
      <td>${fecha(u.ultimo_acceso)}</td>
      <td><div class="acciones-fila">
        <button type="button" class="enlace-boton" data-enlace="${u.id}" data-correo="${esc(u.correo)}">${u.solicitud ? "<b>Generar enlace</b>" : u.pendiente ? "Nuevo enlace" : "Restablecer contraseña"}</button>
        ${u.id === yo.id ? "" : `<button type="button" class="enlace-boton" data-activo="${u.id}" data-valor="${!u.activo}">${u.activo ? "Desactivar" : "Activar"}</button>`}
      </div></td>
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
  if (yo.rol === "administrador") {
    document.querySelectorAll("[data-solo-admin]").forEach((x) => (x.hidden = false));
    if (location.hash.slice(1) !== "usuarios") api("/api/admin/usuarios").then((d) => contarPedidos(d.usuarios)).catch(() => {});
  }
  if (esRevisor()) {
    document.querySelectorAll("[data-equipo]").forEach((x) => (x.hidden = true));
    document.querySelector(".panel-cabecera strong").textContent = "Panel del revisor";
  }
  $("form-pdt").hidden = !preparaPDT();
  $("form-revisar").hidden = !preparaPDT();
  ir();
  if (!esRevisor() && location.hash.slice(1) !== "evaluar") api("/api/panel/evaluar").then((p) => pintarPendientes(p.pendientes)).catch(() => {});
  if (!location.hash.startsWith("#pdt")) api("/api/pdt/declaraciones").then((d) => contarPDT(d.declaraciones)).catch(() => {});
});

// ---------------- Copia de seguridad (solo administrador) ----------------
$("b-respaldo")?.addEventListener("click", async () => {
  $("b-respaldo").disabled = true; $("respaldo-estado").textContent = " Armando la copia…";
  try {
    const f = new Date().toISOString().slice(0, 10);
    await descargar("/api/admin/respaldo", `respaldo_tributia_${f}.sql`);
    $("respaldo-estado").textContent = " Listo. Guárdala en un lugar privado.";
  } catch (err) { $("respaldo-estado").textContent = " " + err.message; }
  finally { $("b-respaldo").disabled = false; }
});
