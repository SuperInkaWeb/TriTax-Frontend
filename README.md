# TriTax-Frontend · TributIA Perú

Páginas del agente tributario (HTML, CSS y JavaScript, sin dependencias):

| Página | Para quién |
|---|---|
| `index.html` | Chat de consultas tributarias (todos los usuarios) |
| `login.html`, `activar.html` | Inicio de sesión, primera cuenta de administrador y activación de cuentas |
| `panel.html` | Panel del especialista: fuentes, **PDT 621 / 617** (subir Excel o SIRE, decidir alertas, enviar a revisión), evaluación a ciegas Claude vs. modelo propio, avance del modelo, reportes y usuarios. El revisor solo ve la sección PDT, donde aprueba u observa |
| `fuentes.html`, `terminos.html` | Fuentes y metodología; términos y privacidad |

La API está en el repositorio **TriTax-Backend**.

## Dirección del backend
`config.js` indica a qué backend se conectan las páginas:
```js
window.TRIBUTIA_API = "https://tritax-backend.onrender.com";
```
Vacío (`""`) = el mismo servidor que entrega las páginas. En Render, `render.yaml` escribe este archivo al publicar, con la variable `API_URL`.

## Publicar en Render
1. **New → Blueprint** → este repositorio → completa `API_URL`.
2. En el backend, agrega la dirección de este sitio en `FRONTEND_ORIGINS`.

## Probar en una computadora
```
python3 -m http.server 8080
```
y abre http://localhost:8080 (con `config.js` apuntando al backend, y `http://localhost:8080` en `FRONTEND_ORIGINS` del backend).
