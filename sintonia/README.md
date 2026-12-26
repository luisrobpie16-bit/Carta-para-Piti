# Sintonía — Nuestro rincón

Módulo web autónomo, sin SDK externos ni dependencias. Conserva las dos páginas existentes y el estilo de papel del proyecto. Requiere Node.js 24 LTS o posterior para el servidor SQLite.

## Desarrollo local (PowerShell)

Desde la raíz del repo:

```powershell
$env:SINTONIA_SETUP_KEY = node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
$env:SINTONIA_SETUP_KEY  # guardar en privado; usar en Crear nuestro espacio
node sintonia/server.mjs
```

Abrir http://127.0.0.1:8787/ y entrar en Sintonía. Crear el espacio, generar invitación y usar un perfil de navegador separado para simular la pareja. Datos persistentes en el directorio privado del usuario, fuera del repositorio. Las pruebas usan exclusivamente SQLite en memoria.

```powershell
node --test sintonia/server.test.mjs
```

## Publicación para ambos iPhone (todavía no realizada)

En GitHub Pages se muestra una vista de prueba interactiva, con ejemplos ficticios, sin solicitudes a la API ni almacenamiento de estados. Se puede probar también con `?demo=1`.

GitHub Pages es estático y no puede ejecutar este servidor. Para compartir estados reales entre teléfonos, se requiere un servidor Node con HTTPS (proxy inverso), disco persistente privado y el mismo origen para la página y la API. Configurar `SINTONIA_ORIGIN` con el origen público HTTPS, `SINTONIA_SETUP_KEY` con una clave aleatoria privada de al menos 24 caracteres, `SINTONIA_DB` fuera del repo (volumen privado, permisos restringidos al proceso) y `PORT`/`SINTONIA_HOST` según el hosting. No entregar la clave de configuración a terceros. No incluir bases, registros, invitaciones ni claves en Git. El proxy no debe registrar cuerpos ni cookies. Utilizar un proxy con límites de peticiones y TLS. No publicar la carta/fotos desde un repo público sin revisar su acceso primero.

El módulo no ofrece cuentas por correo ni recuperación automática: la cookie privada vincula ese navegador durante 30 días. Si se pierde un acceso, la otra persona puede desvincular y comenzar de nuevo; si ambos lo pierden, el operador debe reiniciar los datos del espacio fuera del repo. No hay historial de estados ni alertas push. Las actualizaciones se consultan cada 5 segundos mientras la página está abierta; si no hay conexión, no muestra el estado previo como vigente. La vigencia se aplica en servidor. Cada persona modifica únicamente su registro; el código de invitación es aleatorio, de un solo uso y vence a los 15 minutos. Ambas personas pueden desvincular y eliminar el vínculo y estados.

No se necesita instalar una app nativa; en Safari se podrá añadir a pantalla de inicio una vez hospedado. No es un widget interactivo de iOS, y no garantiza actualización con Safari cerrado. Verde nunca equivale a consentimiento; ambos conservan el derecho a cambiar de opinión.

Prueba visual automatizada en Windows con Edge: `node sintonia/browser.test.mjs` (usa solamente datos ficticios).
