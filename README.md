# Control de Flota

App web (instalable en el celular) para llevar viajes, gastos, cuenta de choferes, aceite y llantas,
sueldos y deudas de la flota. Usa **Firebase**: login con Google, base de datos Firestore en tiempo
real (funciona también sin señal y sincroniza al volver) y Firebase Hosting.

La app empieza vacía.

## Puesta en marcha (una sola vez)

1. **Crear el proyecto** en <https://console.firebase.google.com> → *Agregar proyecto* (Analytics no hace falta).
2. **Login con Google**: *Compilación → Authentication → Comenzar → Google → Habilitar*.
3. **Base de datos**: *Compilación → Firestore Database → Crear base de datos* → modo **producción**,
   región cercana (por ejemplo `southamerica-east1`).
4. **Tu acceso de administrador**: después de publicar, abre la app y entra con tu cuenta de Google.
   Como todavía no hay administrador, aparece el botón **«Ser el administrador»**. Solo el primero
   puede usarlo; después queda bloqueado. Hazlo en cuanto publiques.
5. **Publicar** (en una computadora con Node.js):
   ```bash
   npm install -g firebase-tools
   ```
   ```bash
   firebase login
   ```
   Desde la carpeta del proyecto (ya apunta a `control-flota-22dfa`):
   ```bash
   firebase deploy
   ```
   Esto sube la app y las reglas de seguridad. La dirección queda como `https://control-flota-22dfa.web.app`.

## Dar acceso a otras personas

Entra como administrador → botón **Usuarios** (arriba) → escribe su correo de Google y el permiso:

| Permiso | Qué puede hacer |
|---|---|
| Administrador | Todo, incluidos **Sueldos** y **Deudas**, y dar o quitar accesos |
| Editor | Registrar y corregir camiones, choferes, viajes, gastos, entregas y mantenimiento |
| Solo lectura | Ver, sin cambiar nada |

Quien no esté en la lista ve el mensaje «todavía no tiene acceso». Las reglas de `firestore.rules`
lo hacen cumplir en el servidor, no solo en la pantalla.

## Instalar en el celular

Abre la dirección en Chrome (Android) → menú ⋮ → **Instalar app** / **Agregar a pantalla de inicio**.
En iPhone: Safari → Compartir → **Agregar a inicio**.

## Estructura

```
public/
  index.html            página
  css/app.css           estilos (verde y blanco, letra grande)
  js/app.js             lógica y pantallas de la flota
  js/backend.js         Firebase: login, permisos, base de datos, pantalla «Usuarios»
  js/firebase-config.js configuración solo para pruebas fuera de Firebase Hosting
  sw.js, manifest.webmanifest, icons/   app instalable y uso sin señal
firestore.rules         quién puede leer y escribir qué
firebase.json           configuración de hosting
```

Colecciones en Firestore: `camiones`, `conductores`, `viajes`, `gastos`, `entregas`,
`mantenimientos`, `config` (tarifas), y solo para administradores `sueldos`, `sueldos_base`, `deudas`.

## Probar en tu computadora (opcional)

```bash
firebase emulators:start --only auth,firestore,hosting --project demo-flota
```
Abre <http://localhost:5000/?emu>. Con `?emu` la app usa los emuladores locales en vez de la base real.

## Al publicar cambios

Sube el número de `CACHE` en `public/sw.js` (por ejemplo `flota-v2`) para que los celulares tomen la
versión nueva, y vuelve a ejecutar `firebase deploy`.
