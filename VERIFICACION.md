# Verificación de Auto Artes 1.4.0

## Pantallas y navegación

Chromium comprobó 16 vistas en 23 tamaños verticales y sus 23 equivalentes horizontales. Las 736 verificaciones terminaron sin desbordamientos ni errores de JavaScript. Los anchos verticales van de 320 a 480 píxeles CSS. La diagonal de 4,8 a 7 pulgadas por sí sola no determina el espacio disponible. La prueba simula ventanas, sin cubrir cada teléfono físico.

La navegación entre módulos limita la espera a 4,9 segundos y ofrece reintentar. Una lectura simulada sin respuesta se interrumpió a los 4,81 segundos. El límite controla la espera de la interfaz. La velocidad de la red, el inicio de sesión y la confirmación de escrituras tienen tiempos independientes. Si un guardado tarda demasiado, revisa el registro antes de repetirlo.

## Carga de la instalación local

Se crearon 300 cuentas de prueba y 600 operaciones. Se comprobaron 900 operaciones al terminar, sin errores HTTP ni diferencias en los saldos verificados.

| Etapa | Solicitudes | 95 % dentro de | Tiempo máximo |
| --- | ---: | ---: | ---: |
| Ingresos simultáneos | 300 | 18,647 s | 20,146 s |
| Navegación con sesión iniciada | 9.360 | 1,273 s | 2,168 s |
| Guardados simultáneos | 300 | 1,639 s | 1,667 s |

La prueba midió el servidor Node en un entorno local. La ráfaga de ingresos tardó más de cinco segundos. Para 300 accesos a la vez, se debe dimensionar el servicio de autenticación y repetir la prueba en una instalación autorizada con infraestructura equivalente. El sitio publicado usa un entorno diferente y una sola cuenta propietaria. No se sometió a esa carga.

## Repetir las pruebas

- `npm test` comprueba permisos, montos, atribución, cifrado y operaciones con bases temporales.
- `npm run carga` realiza la prueba local con 300 sesiones. Requiere memoria y CPU disponibles.
- `npm run movil` requiere Python 3, Playwright para Python y Chromium. Usa una copia local de la interfaz.

Se comprobó la respuesta de las páginas web y el bloqueo de acceso anónimo a la información privada. El acceso de la cuenta propietaria y la consulta de metadatos se probaron en un entorno simulado, sin un token personal real.
