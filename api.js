// Comunicación con el backend: funciona con el frontend en el mismo servidor
// (sesión por cookie) o publicado en otro dominio (sesión por token).
(function () {
  const BASE = String(window.TRIBUTIA_API || "").replace(/\/+$/, "");
  const CLAVE = "tributia_token";
  const leer = () => { try { return localStorage.getItem(CLAVE) || ""; } catch { return ""; } };

  window.tributia = {
    base: BASE,
    url: (ruta) => (ruta && ruta.startsWith("/") ? BASE + ruta : ruta),
    guardarToken(token) { try { if (token) localStorage.setItem(CLAVE, token); } catch {} },
    borrarToken() { try { localStorage.removeItem(CLAVE); } catch {} },
    fetch(ruta, opciones = {}) {
      const cabeceras = new Headers(opciones.headers || {});
      const token = leer();
      if (token) cabeceras.set("Authorization", "Bearer " + token);
      return fetch(BASE + ruta, { ...opciones, headers: cabeceras, credentials: BASE ? "omit" : "same-origin" });
    },
    // ¿El enlace apunta a un archivo protegido del backend (fuentes subidas, documentos propios)?
    esProtegido: (url) => typeof url === "string" && (url.startsWith("/fuente/") || url.startsWith("/documentos/")),
    async abrir(url) {
      if (!this.esProtegido(url)) { window.open(url, "_blank", "noopener"); return; }
      const ventana = window.open("", "_blank");
      try {
        const r = await this.fetch(url);
        if (r.redirected || (r.ok && r.headers.get("content-type")?.includes("text/html"))) { ventana.location = r.url; return; }
        if (!r.ok) throw new Error();
        ventana.location = URL.createObjectURL(await r.blob());
      } catch { ventana.close(); alert("No se pudo abrir la fuente. Vuelve a iniciar sesión e inténtalo otra vez."); }
    },
    async salir() {
      try { await this.fetch("/api/sesion/salir", { method: "POST" }); } catch {}
      this.borrarToken();
      location.replace("login.html");
    },
  };

  // Clic en cualquier enlace con data-protegido: se abre con la sesión
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[data-protegido]");
    if (!a) return;
    e.preventDefault();
    window.tributia.abrir(a.getAttribute("data-protegido"));
  });
})();
