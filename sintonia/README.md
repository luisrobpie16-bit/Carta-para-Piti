# Sintonía - Nuestro rincón

## Producción en GitHub Pages

Sintonía usa Supabase PostgreSQL mediante un RPC autenticado por códigos individuales de alta entropía. Las tablas del esquema privado tienen RLS y no tienen permisos directos para los roles de clientes. La función pública verifica el hash del código, controla las operaciones válidas y devuelve solo el estado actual de cada integrante de la pareja. No se usa un JWT de administración, ni la contraseña PostgreSQL, ni una clave secreta en el frontend. La clave publishable es pública y no autoriza por sí sola acceso a estados.

- Código de configuración: generar en el panel privado, guardar fuera de Git. Código de un solo uso; creación permitida solo si no existe una pareja. La invitación de la pareja es de un uso y vence en 15 minutos.
- Cada navegador recibe un código individual, guardado de forma persistente en localStorage (sessionStorage solo como respaldo si el navegador impide persistencia). Guardarlo en un gestor de contraseñas; puede recuperarse la sesión con él. El código vence después de 30 días sin acceso. No compartirlo con la otra persona.
- Actualización automática cada 5 segundos con la página abierta. No usa Realtime WebSocket. Las notificaciones web requieren activación individual y un navegador compatible; la entrega depende del sistema operativo.
- Los estados caducados se eliminan de las respuestas y se limpian al consultar. No se crea una tabla histórica. El proveedor puede conservar copias técnicas y logs según su política; no se ofrece cifrado de extremo a extremo.
- GitHub Pages comparte origen con otros proyectos del mismo usuario. No cargar scripts de terceros en Sintonía; para más aislamiento usar un origen exclusivo. La sesión recuerda el código de acceso en el navegador; no guarda estados en este almacenamiento. El acceso queda disponible para quien use ese navegador desbloqueado y otros scripts del mismo origen. Cerrar sesión en equipos compartidos. Safari puede eliminar los datos en modo privado o al limpiar el navegador.
- Las dos personas pueden desvincular y revocar ambos accesos, y olvidar su propia sesión sin borrar el vínculo. Si se pierden ambos códigos, el administrador debe restablecer el espacio con acuerdo de ambas personas. Después de desvincular se necesita otro código de configuración.
- Verde expresa disposición, nunca consentimiento.

El archivo supabase-schema.sql es la migración inicial para un proyecto vacío, sin ninguna clave privada. Para configurar la clave de inicio, el administrador puede ejecutar el siguiente SQL en el panel privado solo si no existe pareja. Guardar el resultado fuera de Git y NO compartirlo ni pegarlo en el chat.

~~~sql
with new_code as (
 select replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','') as code
)
update sintonia_private.control c
set setup_hash=sha256(convert_to(new_code.code,'UTF8'))
from new_code
where c.id=1 and not exists(select 1 from sintonia_private.member)
returning new_code.code as setup_code;
~~~

Pruebas locales: node --test sintonia/server.test.mjs y node sintonia/browser.test.mjs. Prueba cloud solo con espacio vacío y clave TEMPORAL creada específicamente para la prueba: SINTONIA_CLOUD_TEST=1, SINTONIA_TEMP_TEST_KEY=<clave temporal> (variables de entorno); node sintonia/browser.test.mjs. Nunca ejecutar con el código real de la pareja. Revocar el código temporal al terminar.

La vista de demostración sin datos está disponible con ?demo=1. El servidor Node/SQLite local sigue disponible para simulación independiente:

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

## Notificaciones push (PWA)
- iOS 16.4 o posterior: agregar Sintonía a la pantalla de inicio desde Safari, abrir desde el icono, recuperar el acceso personal si hace falta y activar notificaciones. Cada persona otorga permiso desde su propio dispositivo.
- El service worker se limita a /sintonia/; no almacena estados, códigos ni páginas. El aviso genérico no contiene colores, notas ni identidad.
- Migración aditiva: sintonia/supabase-push.sql. No modifica los miembros existentes. Las suscripciones pertenecen a su hash individual y se eliminan al desvincular; no se devuelven desde el RPC público.
- Configurar en Vault (panel SQL privado) los valores de sintonia_vapid_public y sintonia_push_hook. Configurar en Edge Functions Secrets SINTONIA_VAPID_PUBLIC, SINTONIA_VAPID_PRIVATE y SINTONIA_PUSH_HOOK. Nunca subir claves privadas ni secrets a Git.
- Generar VAPID con web-push generate-vapid-keys o Node crypto ECDH prime256v1, formato base64url sin relleno (pública sin comprimir 65 bytes, privada 32). Hook aleatorio 32 bytes.
- Desplegar supabase/functions/sintonia-push/index.ts con verify_jwt=false, puesto que la función autoriza la llamada mediante el secreto propio y solo acepta ID de evento de un uso. La función usa el service role solo dentro de Edge Runtime y no registra información privada.
- El trigger encola avisos con pg_net después de publicar/cambiar el estado, no por consultas, expiración o renovación de sesiones. Solo recibe el otro integrante si activó push. TTL 10 minutos; entrega no garantizada, sin historial de notificaciones. Enviar únicamente a endpoints de proveedores reconocidos.
- Probar con datos ficticios en una instancia independiente antes de activar para usuarios reales. No usar la pareja activa para pruebas.
- Pruebas: node --test sintonia/push.test.mjs. Para la prueba PostgreSQL desechable con PGlite, definir PGLITE_MODULE con la ruta de su dist/index.js y ejecutar node --test sintonia/push.sql.test.mjs (Vault y pg_net simulados).