# Llevarse esta web

Esta web es tuya entera: el código, la base de datos y las fotos. Puede seguir donde está o
mudarse a cualquier servidor, sin depender de quien la hizo. Aquí está cómo; hace falta
alguien que se maneje con una terminal.

## Qué hay que tener

| Qué | Para qué | Dónde está |
|---|---|---|
| El repositorio | El código | GitHub: que te lo transfieran, no que te inviten |
| El dominio | La dirección | A tu nombre, en tu cuenta del registrador |
| La base de datos | Textos, ajustes, usuarios y solicitudes | Una copia (más abajo) |
| Las fotos | Con sus originales sin recortar | En la misma copia |

Si sólo cambia de manos y no de sitio, no hace falta nada de lo que sigue: Vercel y Neon
permiten transferir un proyecto a otra cuenta. Después, cambia las claves (al final).

## Ponerla en un servidor propio

Un servidor Linux con [Docker](https://docs.docker.com/engine/install/), 4 GB de memoria, los
puertos 80 y 443 abiertos y el dominio apuntando a él.

```bash
git clone <el repositorio> web
cd web
cp .env.docker.example .env
```

Rellena `.env`: cada línea dice qué es. Y arranca:

```bash
docker compose up -d --build
```

Eso pone en marcha la web, su base de datos y el certificado HTTPS, que se renueva solo. Si
algo no va, lo cuenta `docker compose logs web`.

La web nace vacía y sin usuarios. Si es una mudanza, sigue en el apartado siguiente. Si
empieza de cero, esto crea el primer usuario, con contenido de ejemplo, y enseña su contraseña
una sola vez:

```bash
docker compose run --rm -e SEED_EMAIL=tu@correo.es web npm run seed
```

## Traerse la web desde donde está ahora

Se hace desde el servidor nuevo, ya en marcha y con **la misma versión del código** que la web
vieja. La vieja sólo se lee: sigue funcionando hasta que cambies el dominio.

1. **Las llaves de la vieja.** Crea `copias/vieja.env` con las dos. La primera está en el panel
   de Neon (*Connect*) y la segunda en el de Vercel (*Storage*). `vercel env pull` no sirve:
   devuelve los secretos tapados.

   ```
   DATABASE_URL=postgresql://…
   BLOB_READ_WRITE_TOKEN=vercel_blob_rw_…
   ```

2. **La copia.** Avisa antes de que nadie edite en el panel: lo que se escriba en la web vieja a
   partir de aquí no viaja, y las solicitudes del formulario tampoco.

   ```bash
   docker compose run --rm web npm run backup -- --env copias/vieja.env
   ```

3. **La restauración**, con el nombre que acaba de decir:

   ```bash
   docker compose run --rm web npm run restore -- copias/<fecha>
   docker compose restart web
   ```

4. **Míralo antes de cambiar el dominio.** Pon en `SITE_DOMAIN` una dirección provisional que
   ya apunte aquí (`nueva.ejemplo.es`) y ejecuta `docker compose up -d`. Entra al panel con tu
   usuario de siempre, mira las fotos y envía el formulario.

5. **Cambia el dominio**: en el registrador, que apunte a este servidor; en `.env`, vuelve a
   poner el bueno en `SITE_DOMAIN`; y `docker compose up -d`.

6. **Borra `copias/vieja.env`** y, cuando lleve unos días bien, da de baja lo viejo.

## Copias de seguridad

Nadie las hace por ti en un servidor propio. Esto guarda en `copias/` la base de datos y las
fotos, y se queda con las catorce últimas:

```bash
docker compose run --rm web npm run backup -- --keep 14
```

Para que sea cada noche, una línea en `crontab -e`, con la carpeta de la web:

```
0 4 * * * cd /srv/web && docker compose run --rm -T web npm run backup -- --keep 14
```

**Una copia en el mismo servidor no salva de perder el servidor**: llévatelas a otro sitio. Y
trátalas como a la propia web, porque llevan los datos de quien te ha escrito.

Volver a una copia borra lo que haya ahora, así que hay que decirlo con `--replace`. Antes
guarda otra de lo que va a borrar:

```bash
docker compose run --rm web npm run restore -- copias/<fecha> --replace
docker compose restart web
```

## Actualizar

```bash
git pull
docker compose up -d --build
```

Los cambios de la base de datos se aplican solos al arrancar. Haz una copia antes. De vez en
cuando, `docker compose pull && docker compose up -d --build --pull always` trae las
correcciones de seguridad de la base de datos y del servidor.

## Las fotos en otro sitio

Por defecto se guardan en este servidor. Para llevarlas a un almacén compatible con S3
—Amazon, Cloudflare R2, Hetzner, OVH, Scaleway— haz una copia, rellena las líneas `S3_` de
`.env`, ejecuta `docker compose up -d` y restaura la copia con `--replace`.

## Cambiar las claves

Quien ha tenido una clave la sigue teniendo. El día que la web cambie de manos:

- `PAYLOAD_SECRET`, por una nueva: cierra todas las sesiones y no estropea nada.
- La contraseña de la base de datos y las claves del correo y del almacén, en cada proveedor.
- Los usuarios del panel (`/admin`): borra los que no sean tuyos y cambia tu contraseña.
- Los permisos en GitHub, en el registrador del dominio y en Search Console.

## Lo que dice la ley que hay que decir

La política de privacidad nombra a quien aloja la web y a quien manda sus correos. Al
mudarse cambian, y salen de `HOSTING_PROVIDER`, `DATABASE_PROVIDER` y `EMAIL_PROVIDER`, en
`.env`. Si se dejan vacíos la página lo cuenta sin nombrarlos, que es peor.
