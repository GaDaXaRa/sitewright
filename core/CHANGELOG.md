# Cambios de sitewright-core

Qué gana una web al actualizar. Escrito para quien tiene que decidir si le compensa, no
para quien escribió el código.

## 0.20.1 — 30 de diciembre de 2026

- **Las fotos grandes se pueden subir desde el panel en Vercel.** Vercel rechaza las peticiones
  de más de 4,5 MB, y muchas fotos de móvil pesan más. Ahora el navegador las manda directas al
  almacén. El núcleo pone lo que hacía falta para que eso no rompa nada: la copia sin recortar
  se sigue guardando, y la foto tal como salió del móvil —que lleva dentro el lugar donde se
  hizo— se borra en cuanto existe la publicada.

  Hace falta el núcleo **antes** que la plantilla: `sync-core` y después `sync-site --apply`.
  Al revés, las fotos se subirían sin copia y «Volver al original» no tendría a qué volver.

## 0.20.0 — 29 de diciembre de 2026

- **Nadie se da de alta en el panel de una web viva desde fuera.** Mientras la tabla de
  usuarios está vacía, Payload ofrece el panel a quien llegue primero. El proxy de la
  plantilla cerraba las rutas conocidas, y tenía dos huecos: sólo actuaba en Vercel, y
  distinguía mayúsculas cuando el enrutador de Payload no lo hace, así que
  `/api/users/FIRST-REGISTER` entraba también en Vercel. Ahora lo rechaza la propia
  colección de usuarios, que mira quién pide y no por qué dirección. El primer usuario se
  crea con `npm run seed`; en desarrollo nada cambia. Una web que ya tiene usuarios nunca
  estuvo expuesta.
- **El freno del formulario ya no se cree la dirección que manda el visitante.** Leía la
  primera de `x-forwarded-for`, que detrás de un nginx normal la escribe quien envía. Ahora
  lee la que añadió nuestro proxy; con una CDN delante, `TRUSTED_PROXIES=2`. En Vercel no
  cambia nada: allí la cabecera trae una sola.
- **Las páginas legales nombran a quien lleva la web de verdad.** Decían Vercel, Neon y
  Resend en cualquier sitio donde viviera. `siteProviders()` los reconoce por el entorno y
  los demás se escriben en `HOSTING_PROVIDER`, `DATABASE_PROVIDER` y `EMAIL_PROVIDER`; de
  quien no se sabe el nombre se declara el servicio, sin inventarlo. Fuera de Vercel dicen
  además que no se miden las visitas, porque su contador allí no existe.
- **Las fotos pueden vivir fuera de Vercel Blob.** `storageSettings()` lee del entorno si van
  a un almacén compatible con S3, a Blob o al disco, y se niega a arrancar con un S3 a medio
  configurar en vez de guardarlas donde se perderían. `mediaCollection` acepta ese almacén
  (`store`): con él la copia original se guarda por su nombre y no por una dirección, y editar
  una foto la lee de allí y no de la dirección pública de la web. Sin él, todo sigue como
  estaba.
- **El correo puede salir por cualquier servidor SMTP.** `mailSettings()` lo decide igual, exige
  cifrado siempre que haya contraseña y no usa el remitente de pruebas de Resend con otro.
- **Guardar los ajustes rehace todas las páginas.** Lo prometía y sólo rehacía la portada: un
  icono recién subido daba 404 hasta una hora, y el aviso legal seguía con el titular de antes.

  Para que una web viva lo use hacen falta los ficheros nuevos de la plantilla: primero
  `sync-core`, después `sync-site --apply` y `sync-written --apply`, en ese orden. Y las
  dependencias que les faltan, que no las trae ningún `sync`: `npm run doctor` las nombra.

## 0.19.0 — 11 de octubre de 2026

- **Las páginas legales describen la web que las lleva, no la primera que se hizo.** Se
  escribieron para un colectivo de DJs y así se quedaron: una asociación o un portafolio
  publicaban un aviso legal que hablaba de «sesiones publicadas», «contrataciones» y
  «cambios de sala», y una política de privacidad que decía recoger tipo de evento, ciudad y
  fecha aunque su formulario no preguntase por ninguna de las tres. En una página cuyo
  trabajo es ser verdad.

  Ahora reciben un tercer dato, opcional: **de qué está hecha la web** —qué módulos tiene y
  qué campos pide su formulario—. Con él, el aviso dice lo que la web publica, advierte de
  que las fechas pueden cambiar sólo donde se anuncian fechas u horarios, y nombra los
  reproductores de terceros sólo donde hay alguno incrustado; la política de privacidad
  enumera los campos que el formulario pide de verdad, y si no hay formulario lo dice y se
  ahorra las secciones de consentimiento y conservación; la de cookies quita la sección de
  reproductores donde no los hay. Un portafolio (`schemaType: Person`) habla del trabajo de
  la persona, no de «la actividad».

  **Sin ese dato** —una web cuyas páginas son anteriores a esta versión— no se pierde
  ningún aviso: se dice todo lo que se decía, con palabras que valen para cualquier web, y
  sólo se deja de enumerar lo que no se sabe. Para que una web viva pase a describirse a sí
  misma hacen falta las páginas nuevas de la plantilla: primero `sync-core`, después
  `sync-site --apply`, en ese orden, porque las páginas nuevas llaman a funciones que la
  versión anterior no tiene.

## 0.18.0 — 14 de septiembre de 2026

- **La puerta de la tarjeta social pasa de avisar a fallar.** Nació avisando porque el día
  que se escribió ninguna sección de las dos webs en producción tenía descripción ni imagen,
  y una puerta que pone en rojo lo que nadie ha tenido ocasión de arreglar es una puerta que
  alguien desactiva. Con las dos corregidas y en verde, seguir avisando sólo servía para que
  la siguiente web naciera con el mismo hueco.

  El mensaje dice **dónde se arregla** —la descripción sale de Ajustes: «descripción para
  buscadores», el lema o el texto de portada—, que es lo que convierte un rojo en una
  instrucción. La imagen no puede faltar nunca: si no hay foto ni logotipo, está la tarjeta
  dibujada.

  **Ojo con una web sin lema**: `identity.tagline` no es obligatorio en el blueprint, y sin
  él ni el seed escribe nada que heredar. Esa web fallará la auditoría hasta que alguien
  escriba una línea en Ajustes, que es exactamente lo que la puerta pide.

## 0.17.0 — 14 de septiembre de 2026

- **La auditoría mira la accesibilidad de verdad, con axe.** El plan de la v1 prometía
  «axe sin violaciones serias» y lo que había era la mitad del contraste, leído de la hoja
  de estilos. Una web podía salir con imágenes sin texto alternativo, botones sin nombre o
  un salto de encabezado y pasar la auditoría entera.

  Mide sobre el HTML **que ya estaba descargado** —incluidas las páginas que el recorrido
  encuentra pinchando, que es donde apareció el primer fallo real— así que no cuesta ni una
  petición más. Lo que impide usar la página falla; lo que la afea avisa, porque una puerta
  que grita se acaba apagando. Y dice siempre lo que **no** ha podido mirar: `color-contrast`
  necesita la página pintada, y de eso sigue ocupándose la puerta «contraste» sobre los
  tokens, que es donde se decide.

- **Las páginas ya no se comparten peladas.** Una sección emitía **sólo un título**: ni
  descripción ni imagen, así que pegar `/equipo` en un chat daba un enlace desnudo —y es por
  donde más llega la gente a una web pequeña—. Las fichas tenían texto y ninguna foto,
  teniendo cada una la suya delante.

  Ahora cada página resuelve su tarjeta cayendo por una cadena: lo suyo, lo del sitio
  —descripción de buscadores, lema o texto de portada; foto de portada antes que logotipo— y,
  si la web todavía no tiene ninguna imagen, una **tarjeta dibujada** con su nombre sobre su
  color, en `/tarjeta-social.png`. Esa última existe para que la puerta nueva se pueda
  cumplir siempre: una puerta que pide algo imposible es una puerta que alguien apaga.

  La puerta **avisa y no falla**, también a propósito: el día que se escribió, ninguna
  sección de las dos webs en producción tenía descripción ni imagen. Asciende a fallo cuando
  las dos lleven la corrección.

  **Esta llega con los dos comandos**: `sync-site` trae el ayudante y las rutas compartidas,
  y `sync-written` la paleta que necesita la tarjeta dibujada en `site.config.ts`. Con sólo
  el primero, `npm run typecheck` se queja —que es como hay que enterarse—.

- **Arreglado el salto de encabezado que encontró nada más existir.** En su propia página la
  sección se queda sin `<h2>` a propósito —el título es el `<h1>` de la página— pero sus
  fichas seguían en `<h3>`: de `h1` a `h3`, saltando un nivel, en `catalog`, `team`,
  `timetable` y `media`. Y `pricing` pintaba además un `<h2>` vacío. Estaba en producción,
  en una web de cliente, desde que existen las páginas de sección.

  **Los módulos cambian**, así que esto llega con `npm run sync-site`.

## 0.16.0 — 8 de septiembre de 2026

- **El grafo de datos estructurados y `/llms.txt` pasan al paquete.** Viajaban copiados
  dentro de cada web, idénticos: 152 líneas que una errata rompía en todas a la vez y que
  había que corregir a mano repositorio por repositorio. Ahora la lógica es de aquí —probada
  con 30 casos y **al 100% de mutación**— y en la web quedan 41 líneas que sólo dicen a qué
  dirección pertenece: `siteGraph(SITE_URL)` y `llmsTxt(SITE_URL)`.

  Se atan a la dirección porque es lo único que cambia entre sitios, y porque es lo que más
  duele equivocar: un `@id` apuntando al subdominio desechable de la plataforma le dice a un
  buscador que la versión buena de la web es esa. Le pasó a la primera web durante semanas.

  **Los módulos no cambian**: siguen importando `ORG_ID` y `buildHomeJsonLd` de
  `@/lib/jsonLd` como siempre. Y `LlmsContext` se queda en la web a propósito, porque lleva
  los ajustes de ese sitio: un módulo lee la presentación, que es un campo que el generador
  añade por web y que un tipo del paquete no conocería.

  Para recibirlo, una web ya hecha regenera sus dos ficheros; `sync-site` no los toca porque
  son de los que escribe el generador.
- El listón de mutación sube de 95,56% a **96,29%** con los dos módulos nuevos dentro.

## 0.15.0 — 8 de septiembre de 2026

- **La auditoría mide sola el texto sobre cualquier color de la paleta.** Hasta ahora
  comparaba una lista fija de parejas, y las webs que declaran colores propios —una banda
  índigo, un detalle dorado— se quedaban con ese texto sin medir. Ahora, además de la lista,
  busca en la hoja toda pareja `--on-<color>` / `--<color>` y la mide igual: la convención
  que ya usaba el botón, aplicada a lo que venga. Una web sin colores propios no nota nada.
- **El mensaje de error del formulario deja de ir en el segundo color de marca.** Ahora va en
  el acento. Eran dos problemas en la misma línea: «no se ha podido enviar» salía en el oro
  de Sandunguera —un error no es un color de marca—, y `--accent-soft` era el único token que
  la hoja leía como texto sin que ninguna puerta lo midiera. Ahí daba **3,88:1**, por debajo
  del AA, en la frase que alguien lee justo cuando algo acaba de fallar. En el acento da
  6,44. La puerta de contraste mide ahora esa pareja, así que no puede volver a pasar.

  Las webs ya hechas lo reciben regenerando su hoja: es un fichero que el generador escribe
  por sitio, y `sync-site` no lo toca.
- **El blueprint acepta los colores propios de un diseño**, con nombre libre, en
  `design.palette.extras`. Los diez de siempre tienen papel fijo y una web real usa más:
  Organic Yoga pinta sus bandas con un índigo y sus detalles con un ocre, en cuarenta y
  cuatro sitios de su hoja, y sin un hueco donde declararlos la única salida era escribir el
  hexadecimal a mano en cada regla. Cada uno sale con su tinta **medida**, no elegida.

  Y medirla dejó ver algo: en Organic Yoga, la tinta del propio sitio da **4,32:1** sobre su
  verde matcha, por debajo del 4,5 que pide el AA. Medirlo devuelve un negro que da 5,06.
  Elegido a ojo, ese texto habría salido a producción.

- **Segunda pasada al índice, esta vez con la lista de consumidores delante.** La de 0.14.0
  se hizo a ojo; ésta se hizo mirando las tres webs en producción, la plantilla y los
  módulos, y sale de ahí una regla que se puede repetir: **sale del paquete lo que alguien
  nombra**. Dejan de exportarse las piezas que el propio núcleo cablea por dentro:
  - de `sitewright-core/payload`, los ganchos `saveOriginalCopy` y `versionUrls` y los
    endpoints `restoreOriginalEndpoint` e `imageOpsEndpoint` —con `invertImage`,
    `clearImageBackdrop` y `OPS_ERROR`—, que **monta `mediaCollection`**;
  - de `sitewright-core`, las decisiones de la copia original (`decideOriginalCopy`,
    `rejectionReason`, `fileToRestore`, `RESTORE_ERROR` y sus tipos), `contrastRatio` —la
    usa `buttonColors` y la auditoría—, `joinWithAnd`, `PROVIDER_NAMES`,
    `initials`, `CMS_ICON_ROUTE` y los topes del freno del formulario (`MAX_PER_IP`,
    `MAX_GLOBAL`, `GLOBAL_WINDOW_MS`), que aplican `countSince` y `exceedsGlobalCeiling`.

  **Ninguna función cambia**: la copia original se sigue guardando, el panel sigue quitando
  fondos y volviendo al original, y el freno del formulario sigue frenando igual. Lo que se
  deja de prometer es la forma de montarlo a mano, que ninguna web usaba.

  Sí sigue saliendo `IP_WINDOW_MS`, porque el módulo de contacto purga con él su propio mapa
  de IPs; y `relationId`, porque subsuelo lo usa en cuatro ficheros. Comprobarlo antes fue
  la diferencia entre una limpieza y romper una web.
- **Se va `relationPointsTo`**, que no la llamaba nadie: ni una web, ni la plantilla, ni el
  propio núcleo. Sólo la llamaba su prueba.

## 0.14.0 — 8 de septiembre de 2026

- **El paquete deja de exportar lo que ninguna web usaba.** Se van del índice `compareVersions`,
  `normaliseVersion`, `versionsAfter`, `changelogSections` y `diagnose` —herramienta del
  `doctor` de la fábrica, que ahora vive con él— y las funciones de recorte de fondo
  (`colourDistance`, `isBackdrop`, `flatBackdrop`, `backdropShare`, `clearBackdrop`,
  `NO_BACKDROP`, `TOO_MUCH_BACKDROP`), que sólo las usa por dentro el endpoint de imágenes
  de `sitewright-core/payload`. **La función del panel no cambia**: quitar el fondo de un
  logo sigue estando donde estaba. Lo que cambia es que cada símbolo exportado era una
  promesa de compatibilidad, y estas no se le prometían a nadie.
- **La auditoría deja de preguntarle al registro npm.** Se va la puerta «Al día con el
  núcleo» y la opción `core` de `runAudit`: metía red y no determinismo en la puerta que
  juzga un despliegue, para decir lo mismo que ya dice `doctor`. Una web atrasada funciona;
  eso es mantenimiento, no un fallo de despliegue.
- **Dos textos de relleno menos que marcaban webs sanas.** «Aquí va» y «de ejemplo» estaban
  sueltos en la lista de placeholders y son español corriente: una web que explicara algo
  con un ejemplo salía avisada por escribir bien. Ahora se buscan las frases enteras del
  seed.

## 0.13.0 — 7 de septiembre de 2026

- **Una entrada menos en la auditoría: se va `--migrations-db` (y `AUDIT_DATABASE_URL`).**
  Servía para mirar la base de producción con un rol de sólo lectura después de cada
  despliegue, y no compensaba lo que costaba —un rol de Postgres a medida, su contraseña y
  su rotación—: el fallo caro que buscaba, un campo declarado que ninguna migración tiene,
  lo caza `schema:check` en cada push, sin conectarse a nada y **antes** de desplegar; y
  las migraciones sin aplicar no pueden existir después de un despliegue con éxito, porque
  las aplica el propio build. `--db` sigue estando, para mirar una base desde el portátil.

## 0.12.5 — 7 de septiembre de 2026

- Cuando la base no contesta, la auditoría dice por qué. Antes escribía «No se pudo
  consultar la base: AggregateError», que es lo que `pg` lanza al no poder conectarse y no
  informa de nada: ahora nombra el motivo —no resuelve el servidor, nadie contesta en ese
  puerto, la contraseña no vale—.

## 0.12.4 — 7 de septiembre de 2026

- **La puerta del esquema puede mirar producción sin que la de la conexión mienta.** Antes
  las dos leían la misma cadena, así que darle a la auditoría un rol de sólo lectura habría
  puesto en verde una puerta que habla de la conexión que usa la web —y esa seguiría sin
  comprobarse—. Ahora `--migrations-db` (o `AUDIT_DATABASE_URL`) es una entrada aparte: con
  ella el «1 sin comprobar» de todas las auditorías pasa a comprobar de verdad si la base
  tiene marcas de modo desarrollo y si están aplicadas todas las migraciones.

## 0.12.3 — 7 de septiembre de 2026

- La puerta que estrena 0.12.2 buscaba el título de la vista, que Payload manda en la
  pestaña aunque sólo sirva el login: se habría puesto roja en webs que están bien.
  Ahora mira el maquetado de la guía y nada más.

## 0.12.2 — 7 de septiembre de 2026

- **La guía del panel ya no se sirve sin haber entrado.** Payload pinta una vista propia
  sin mirar la sesión —sólo redirige cuando la ruta no existe—, así que cualquiera que
  pidiera `/admin/guia` recibía la documentación entera. Ahora lleva al login y vuelve a
  la guía al entrar. No se escapaba ningún dato, pero sí el mapa del panel. La auditoría
  lo comprueba en cada despliegue, para que no dependa de que alguien se acuerde.

## 0.12.1 — 7 de septiembre de 2026

- **La guía se lee mejor.** La plantilla del panel no pone relleno vertical a una vista
  propia, así que el título salía pegado al borde de arriba y el texto ocupaba toda la
  pantalla de ancho. Ahora tiene márgenes, ancho de lectura, índice en tarjeta y los
  campos en forma de tabla de referencia, que es como se consultan: buscando uno, no
  leyendo de corrido. Con `npm run preview:guide` se ve sin levantar el panel.

## 0.12.0 — 4 de septiembre de 2026

- **La guía de la clienta, dentro de su panel, y documenta el CMS entero.** Habla de su web
  con los nombres que ella le puso —«Bolos», no «agenda»—, y vive donde trabaja en vez de
  en un documento que se queda viejo el día que cambia algo. Ocho apartados y treinta y
  siete campos explicados: cada colección, las fotos y sus tres ediciones, la portada, los
  buscadores, el banner de cookies y **los datos legales**, incluido qué pasa si se
  equivoca en ellos.

## 0.11.0 — 4 de septiembre de 2026

- Primera versión de la guía, sin la parte legal.

## 0.10.0 — 4 de septiembre de 2026

- **Puerta nueva: que el título de la portada se lea sobre la foto.** Era el hueco que
  dejaba la de contraste, que compara pares de la paleta —y «texto sobre foto» depende de
  una imagen que alguien sube después—. Falla cuando se quita el oscurecimiento y el texto
  queda del mismo color que el fondo de la web, que es el fallo exacto que llegó a
  producción; avisa cuando no hay velo y el color es otro, porque ahí depende de la foto.

## 0.9.0 — 4 de septiembre de 2026

- **Dos ediciones más para las imágenes, desde el panel**: «Invertir colores» y «Quitar el
  fondo». Las dos son seguras porque la copia original ya se guardaba al subir, así que
  «Volver al original» deshace cualquiera.
- Quitar el fondo **sólo funciona si el fondo es plano**: mira las cuatro esquinas y, si no
  coinciden, se niega y lo dice. No es un recorte inteligente, y con una foto la respuesta
  correcta es no tocarla. El borde suavizado se desvanece en vez de recortarse, que es lo
  que evita el halo del color viejo.

## 0.8.2 — 3 de septiembre de 2026

- **El `--url` que se escribe a mano gana.** El guion `audit` de cada web trae ya su propio
  `--url`, y el CLI se quedaba con el primero: con el servidor local levantado,
  `npm run audit -- --url https://…` auditaba localhost creyendo auditar producción, y el
  informe no decía contra qué dirección hablaba.

## 0.8.1 — 3 de septiembre de 2026

- **Arreglada la puerta de páginas vacías**, que marcaba como huecas las páginas llenas de
  fichas sin foto: el marco gris de un retrato que falta lleva la clase
  `member-photo-empty`, y la comprobación aceptaba cualquier clase que *contuviera*
  «empty». Ahora tiene que ser exactamente esa.

## 0.8.0 — 3 de septiembre de 2026

- **La auditoría avisa de las páginas vacías que la web anuncia.** Una página que dice
  «todavía no hay nada publicado» no es contenido fino: es ninguno, y Google la descubre,
  la rastrea y decide no indexarla. Le pasó a la cuarta web hecha con esto.
- **`sitewright doctor`**: qué versión del núcleo tiene una web, cuántas se está perdiendo
  y qué hay en medio.

## 0.7.0 — 1 de septiembre de 2026

- **Una web puede existir antes que su dominio.** Sin `NEXT_PUBLIC_SITE_URL`, el sitio usa
  la dirección que le da Vercel, que es real desde el primer despliegue.

## 0.6.0 — 1 de septiembre de 2026

- La auditoría comprueba que **todo lo del sitemap se alcanza pinchando**: una página
  indexada a la que no lleva ningún enlace la encuentra Google y no la encuentra nadie.
- Comprueba también que la conexión a la base de datos sea **la agrupada**, que es la que
  aguanta en producción.

## 0.5.1 — 1 de septiembre de 2026

- Se restauró el `repository` del paquete, que se había quitado dando por hecho que el
  repositorio de GitHub no existía. Existía.

## 0.5.2 — 1 de septiembre de 2026

- La página del paquete en npm explica para qué sirve. Sin cambios de código.

## 0.5.0 — 1 de septiembre de 2026

- **El banner de cookies sale sólo si hace falta**, con un interruptor en el panel que
  avisa de lo que implica apagarlo.

## 0.4.0 — 1 de septiembre de 2026

- La puerta de imágenes deja de protestar por lo que **`next/image` ya optimiza**.
- El logotipo se sirve del tamaño en que se ve.

## 0.3.0 — 1 de septiembre de 2026

- **Los colores de los botones se derivan** de la paleta con contraste garantizado, en vez
  de elegirse a ojo.
- Módulo `about` y guía propia para cada web.

## 0.2.0 — 28 de agosto de 2026

- **Cada web tiene su icono**, generado a partir de su nombre y su paleta, y reemplazable
  desde el panel.

## 0.1.0 — 27 de agosto de 2026

- Primera versión: lógica pura, copia de seguridad de las imágenes originales, frenos de
  abuso en los formularios públicos, consentimiento de cookies real, páginas legales
  generadas y la auditoría con sus puertas.
