# Auto Artes · Gran Turismo 1.3.0

RIF J508126700 · Un producto de Nexus Hub

Sitio en español con catálogo público, galería de trabajos de referencia y estudio de marca. El portal administrativo abre en una página separada y agrupa los módulos operativos. La colección de prueba cubre papel ahumado, accesorios, iluminación y sonido. El catálogo, el estudio y el panel de muestra funcionan como HTML, CSS y JavaScript estáticos. Las cuentas y las operaciones reales requieren Node.js y una base privada.

En el encabezado, **Claro** y **Oscuro** cambian la apariencia del portal y del panel. La elección se guarda para futuras visitas en el mismo navegador.

## Demostración

1. Descomprime el ZIP y entra a la carpeta `auto-artes`.
2. Con Node.js 22.13 o superior, ejecuta `npm run demo`.
3. Abre `http://localhost:3000`. En **Administración** elige Administración, Ventas o Caja y compras para completar las credenciales de prueba. Lee y acepta los términos para ingresar. Usa información ficticia.
4. El módulo **Registro por fecha** reúne ventas, compras, cobros y gastos según el perfil. Para ver una muestra sin iniciar sesión, abre `http://localhost:3000/panel.html?muestra=1`. Usa registros ficticios y reinicia al recargar.
5. Abre `guia-de-marca.html` desde la carpeta descomprimida para ver y descargar las propuestas de marca sin servidor.

La demostración usa `data/demo/` y crea su llave local. La tasa inicial de Bs. 100 por USD es ilustrativa. El entorno de prueba incluye un pedido de muestra. Ajusta la tasa desde Administración y registra pedidos, cobros o compras para probar saldos y trazabilidad.

## Operaciones y cuentas

| Perfil | Permisos |
| --- | --- |
| Administración | Pedidos y notas, cobros, gastos y compras. Gestión de cuentas, tasa y repositorio. |
| Ventas | Pedidos por tipo y SKU, notas de entrega, estado y saldos. |
| Caja y compras | Saldos de pedidos, cobros, gastos y compras. Caja recibe un resumen de pedido con código; los datos del cliente y las notas quedan en ventas y administración. |

Un pedido admite hasta 12 renglones y mantiene la tasa con la que se registró. Los cobros se aplican al saldo del pedido. Cada cobro puede registrarse en USD o VES con la tasa vigente. Los gastos y las compras conservan moneda, método, importe, tasa y cuenta responsable. Cada venta, compra, gasto y cobro admite una fecha de operación. La hora de carga y el responsable se conservan por separado. Los registros anteriores usan su fecha de carga en hora de Caracas. Los filtros **Desde** y **Hasta** incluyen ambos días y actualizan los totales en USD y Bs. Los importes en bolívares suman los montos históricos. La aplicación registra pagos reportados por el equipo. La captura automática de tarjetas o el procesamiento por una pasarela bancaria requieren un proveedor y una integración adicional.

## Operación real

1. Duplica `.env.ejemplo` como `.env` y configura un directorio de datos privado. Usa un origen HTTPS real sin ruta adicional para `PUBLIC_ORIGIN`. Sirve el proceso Node detrás de un proxy HTTPS o una plataforma gestionada que termine TLS.
2. Genera `DATA_KEY` con `openssl rand -base64 32`. Crea la contraseña inicial de administración en un gestor de credenciales. Configura esos valores en el gestor de secretos o en un archivo `.env` privado. La base requiere la misma llave tras reiniciar. Custodia copias recuperables de la base y la llave con accesos separados.
3. Ejecuta `node --env-file=.env server.mjs` sin el argumento de demostración. La contraseña inicial solo interviene al crear la primera cuenta. Crea cuentas personales y configura la tasa operativa con su fuente desde Administración.
4. La atención de Auto Artes se enlaza por teléfono al 0424 163 8493. El WhatsApp 0412 820 1275 de Nexus Hub figura como texto para consultas sobre creación de portales. Actualiza `LEGAL_CONTACT` y los enlaces de contacto si cambia. El RIF informado, J508126700, ya figura en el sitio y la guía de marca. Revisa `public/legal.js` para incorporar la razón social legal, el contacto definitivo, la conservación de datos y las condiciones finales de entrega y garantía. Revisa los textos con el responsable de Auto Artes antes de atender clientes. Si publicas una actualización legal sustancial, sube `legalVersion` en `server.mjs` para registrar nuevamente su aceptación.
5. Sustituye el catálogo ilustrativo de `public/catalog-data.json` por fichas autorizadas y confirma compatibilidad, precios y uso de imágenes. Conserva los SKU históricos. La app guarda en cada pedido el SKU, nombre, tipo y precio al momento del registro.

La base local SQLite cifra pedidos, notas, usuarios, aceptaciones, configuración y movimientos con AES-256-GCM y valida su integridad al leerlos. Las contraseñas usan scrypt con sal individual. Los permisos se evalúan en el servidor. Una sesión vence a los 30 minutos de inactividad o a las 8 horas como máximo. Este paquete usa una instancia Node con sesiones en memoria. Para escalar horizontalmente, comparte el almacenamiento de sesión y la política de intentos, y migra la base a una solución compatible con tu infraestructura. Protege y verifica los respaldos antes de usar datos reales.

## GitHub y sitio estático

En **Portal administrativo → GitHub**, guarda el repositorio en formato `propietario/repositorio`. La conexión es de lectura y comprueba el nombre, la rama principal y la visibilidad del repositorio. Para acceso privado, usa un token personal de alcance fino, limitado al repositorio seleccionado con lectura de metadatos.

En el portal operativo, administración puede guardar, reemplazar o retirar el token. Se guarda cifrado en la base del servidor y el campo queda vacío tras guardarlo. También puedes configurar `GITHUB_TOKEN` en el gestor de secretos del servidor; se usa cuando se ha retirado el token registrado en el panel o aún no se ha guardado uno allí. La vista de muestra mantiene desactivado el campo de credenciales.

Para usar la conexión en varios dispositivos, sirve el portal operativo en un dominio HTTPS compartido y abre `/panel.html` desde cada equipo con su cuenta. El repositorio y el token se configuran una vez en ese servidor. Si el alojamiento requiere un proxy HTTPS saliente, usa una versión de Node compatible con `--use-env-proxy` y agrega ese argumento al arrancar. Sube el código al repositorio que elijas después de revisar este ZIP. `.gitignore` excluye bases, llaves y archivos de configuración privada.

Para alojar el catálogo, el estudio de marca y el panel de muestra en GitHub Pages, publica el contenido de `public/` en la carpeta de origen que Pages sirva. El mismo código detecta la disponibilidad del servidor de operaciones. Para servir todo el portal, usa un alojamiento que ejecute `server.mjs` en el mismo origen que la interfaz pública.

## Identidad y fuentes

La identidad inicial es **Gran Turismo**, con diseño Auto Artes propio y colorimetría negra, dorada y crema derivada del logo compartido. El estudio incluye también Oro Clásico, Carbono, Custom Garage y Night Edition. Cada dirección ofrece una firma principal, un monograma y una versión monocroma. El archivo `logos/` incluye 18 PNG transparentes: tres formatos por propuesta para fondo oscuro y las tres firmas de Gran Turismo también en versión para fondo claro. La guía y el estudio abren por defecto con Gran Turismo sobre crema `#F2E6CF`, y conservan el negro `#100E0B` y el oro cálido `#EAB656`.

La dirección de arte toma como referencia la categoría de sitios automotrices de lujo. Las imágenes del portal se generaron para el proyecto. La galería usa fotografías ilustrativas de instalaciones y puede sustituirse por fotografías propias autorizadas de Auto Artes. El diseño se apoya en el logo de Auto Artes compartido y tomó como referencia la estructura de páginas legales de [NEXUS](https://github.com/Venejugosserver/NEXUS) y [NEXUS RELACIONAL](https://github.com/Venejugosserver/NEXUS-RELACIONAL). Las licencias de Barlow Condensed y DM Sans se incluyen en `public/assets/`.

## Verificación

Ejecuta `npm test` con la versión de Node indicada. Las pruebas crean sus propias bases temporales y verifican accesos, monedas, saldos, atribución, reintentos y datos cifrados.
