# Auto Artes · 1.4.0

RIF J508126700 · Un producto de Nexus Hub

## Accesos

- [Portal general](https://auto-artes.venejugos201-2045.chatgpt.site/)
- [Panel administrativo](https://auto-artes.venejugos201-2045.chatgpt.site/panel.html)
- [Manual ilustrado sin conexión](manual/index.html)
- [Presentación editable para descargar en PowerPoint](https://chatgpt.com/space/page_bf8672c5b5988191a1e1a36313bf8024)

Extrae todo el ZIP en una carpeta nueva. Abre **index.html** para elegir un acceso. La web y el panel enlazados requieren internet. El manual local funciona sin conexión.

## Primer ingreso

1. Abre el panel desde el enlace anterior o desde **Administración**, al pie de la web. Inicia sesión con la cuenta propietaria de ChatGPT.
2. Usa el usuario **admin** y la contraseña acordada, incluido el punto final. Revisa y acepta los términos. Pulsa **Entrar al portal**.
3. En **Tipo de cambio**, revisa la fecha valor. Puedes fijar una tasa manual en bolívares por dólar con hasta cuatro decimales. **Usar tasa automática** vuelve a consultar el dólar oficial. Cada movimiento conserva la tasa que se usó al registrarlo.
4. En **Productos**, revisa los precios y SKU de muestra antes de cotizar. Carga imágenes autorizadas en **Trabajos**. La primera reemplaza la galería ilustrativa. Publica testimonios solo con permiso del cliente.
5. Cierra la sesión al terminar, especialmente en un dispositivo compartido. El selector **Claro / Oscuro** guarda la preferencia en el navegador.

La web publicada limita la administración a la cuenta propietaria. El servidor instalable permite crear cuentas individuales de Administración, Ventas y Caja. Las instalaciones tienen bases independientes. Para compartir registros entre equipos, abre la misma dirección del panel en cada uno.

## Ventas y caja

En **Ventas y entregas**, registra la fecha, los artículos por SKU, las cantidades y las notas del pedido. En **Cobros**, selecciona el pedido y registra lo recibido. **Compras** guarda adquisiciones de mercancía y **Gastos** registra egresos operativos. El panel registra pagos informados por el equipo. No procesa tarjetas ni transferencias bancarias.

**Registro por fecha** incluye los dos extremos del intervalo y muestra montos en USD y Bs. El filtro por tipo afecta el detalle. El resumen mantiene los totales del período. La fecha de operación se registra por separado de la hora de carga y de la cuenta responsable. Usa cuentas individuales en la instalación multiusuario para diferenciar a los colaboradores.

## Conexión

1. Crea un token personal con vencimiento y permiso de lectura de metadatos limitado a un repositorio.
2. En **Conexión**, escribe `propietario/repositorio` y pulsa **Guardar repositorio**.
3. Pega la clave en **Token personal** y pulsa **Guardar token**. El servidor la guarda cifrada. La cuenta autorizada puede usar la misma conexión en sus dispositivos.
4. Pulsa **Comprobar conexión**. Verifica nombre, rama y visibilidad. **Reemplazar token** lo renueva. Al usar **Retirar token**, revoca también la clave en su servicio de origen.

La consulta solo lee metadatos. Los datos de clientes y los movimientos se conservan en el servidor del portal. El paquete se entrega sin token de servicio. El manual muestra una comprobación simulada.

## Cómo probar el paquete en tu equipo

Se necesita Node.js 22.13 o posterior. El servidor usa módulos incluidos en Node. Abre una terminal en la carpeta descomprimida, ejecuta `npm run demo` y abre [el sitio de prueba](http://127.0.0.1:3000/) o [el panel de prueba](http://127.0.0.1:3000/panel.html). Selecciona un perfil de demostración. Usa datos ficticios. El modo de prueba mantiene una base independiente en `data/demo/`. Detén el proceso con Ctrl+C.

## Instalación privada con varias cuentas

1. Copia `.env.ejemplo` a `.env`. Configura `PUBLIC_ORIGIN` con el origen HTTPS, sin rutas. Usa un proxy de confianza que termine TLS delante del proceso local. Deja `HOST=127.0.0.1` si el proxy está en el mismo equipo.
2. Elige un directorio restringido para `DATA_DIR`, fuera de los archivos públicos. Genera `DATA_KEY` con `openssl rand -base64 32`. Conserva la llave en un gestor de secretos y respáldala por separado de la base. Perderla impide recuperar los datos cifrados.
3. En la primera instalación, `acceso.json` permite validar la contraseña acordada mediante scrypt y una sal única. Para usar una contraseña distinta antes de crear la base, define `ADMIN_PASSWORD` en el entorno privado. Cambiar esa variable después no modifica las cuentas existentes. Mantén el ZIP y el verificador en privado.
4. Si necesitas la conexión externa, fija `REPOSITORY_API_ORIGIN` al origen HTTPS oficial de confianza de la API del proveedor, sin ruta ni barra final. La consulta usa GET `/repos/{propietario}/{repositorio}`. Puedes dejar `REPOSITORY_TOKEN` vacío y guardar la clave en el panel. Si hay una clave en el entorno, se usa al retirar la guardada en el panel.
5. Ejecuta `node --env-file=.env server.mjs`. Abre el dominio HTTPS configurado, entra en `/panel.html`, crea las cuentas del personal y asigna sus permisos. Sirve únicamente la aplicación a través del proceso. No publiques la carpeta del proyecto, el archivo de entorno ni la base.
6. Antes de trabajar con datos reales, revisa las condiciones de entrega, garantía, privacidad y conservación con Auto Artes. Comprueba los respaldos y su restauración. Evita guardar datos de tarjetas, claves o documentos de identidad en las notas.

Los registros internos y el token se cifran con AES-256-GCM. Los textos, las fotos y los precios que publiques son visibles en internet. Las sesiones privadas vencen tras 30 minutos de inactividad o al cumplir 8 horas. La instalación Node usa SQLite y sesiones en memoria. Para trabajar con varias instancias se requieren sesiones compartidas y almacenamiento coordinado.

## Origen del cambio y archivos

El adaptador admite el formato de Cuentas por Cobrar y Comisiones con `tasas.usd` y `fecha_valor`. Al comprobar el archivo de origen se recibió un error 404. La web usa la [fuente alternativa de dólar oficial del mismo proyecto](https://ve.dolarapi.com/v1/dolares/oficial). En automático se revisa la actualización al consultar el portal después de 30 minutos. Si falla la fuente, comprueba la fecha antes de operar. Puedes fijar una tasa manual hasta restaurar la automática. La instalación Node admite `DATA_DIR/tasa_bcv.json` y la variable opcional `CXC_RATE_URL` con una dirección HTTPS.

- `public/` contiene la interfaz de la instalación Node, el catálogo inicial y los recursos.
- `server.mjs` gestiona cuentas, permisos, operaciones, tasa, cifrado y publicación de contenido.
- `clientes/` contiene los recursos del sitio alojado. `cloud/worker.js` y `cloud/drizzle/` implementan las operaciones y el esquema de esa versión.
- `python3 cloud/build.py` genera la versión alojada en `cloud/compilado/`. Requiere una plataforma con base D1, almacenamiento R2 y cabeceras de identidad verificadas. No confíes en cabeceras de identidad enviadas directamente por visitantes. Las credenciales y los datos del despliegue no se distribuyen.
- `scripts/` contiene las pruebas. [Ver resultados y límites](VERIFICACION.md).

## Marca y atención

El único logo de Auto Artes es una reproducción vectorial del diseño dorado enviado, con el automóvil y la línea de accesorios, iluminación y sonido. El archivo está en `public/assets/auto-artes.svg`. La interfaz solicita Helvetica y usa una alternativa del sistema cuando esa fuente no está instalada.

Atención de Auto Artes · [0424 163 8493](tel:+584241638493)  
Creación de portales · Nexus Hub · 0412 820 1275

***“Y todo lo que hagáis, hacedlo de corazón, como para el Señor y no para los hombres”***  
***Colosenses 3:23***
