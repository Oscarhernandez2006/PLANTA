# SIGPRO staging en Dokploy

Una aplicación contiene la web compilada y la API bajo el mismo dominio. La API sigue en `/api`; las rutas React funcionan al entrar directamente o recargar. El escritorio y el agente local no se incluyen en la imagen. La web autenticada muestra una franja **STAGING**.

La rama `staging` parte de `main`. Los cambios locales del informe no forman parte de esta rama. En esta rama, el `Dockerfile` predeterminado contiene web y API. Los archivos de la rama `main` y su despliegue de producción no se modifican.

## 1. Base de datos aislada

Crear en el proyecto staging de Dokploy un servicio **PostgreSQL 16**, con:

- Base y usuario exclusivos del servicio staging; pueden ser `planta_staging` o los nombres configurados en Dokploy, incluso `postgres`.
- Contraseña nueva y aleatoria, distinta de producción.
- Volumen persistente y backups propios. No publicar el puerto PostgreSQL a Internet.

Usar el hostname interno mostrado por Dokploy tanto en `DATABASE_URL` como en `STAGING_DATABASE_HOST` (solo hostname, sin protocolo ni puerto). Esto confirma explícitamente el servidor elegido para staging. Se comprueban la base y el usuario reales contra la URL. Si se omite `STAGING_DATABASE_HOST`, solo se admite la configuración anterior con base y usuario `planta_staging`.

Asegurar que la aplicación y la base puedan comunicarse dentro del proyecto/red. El usuario staging no debe tener acceso a la base de producción. **No copiar la conexión `.env` local ni credenciales de producción.**

## 2. Aplicación web

Crear una **Application** nueva (no reutilizar la aplicación de producción):

| Campo Dokploy | Valor |
| --- | --- |
| Repository | `Oscarhernandez2006/PLANTA` |
| Branch | `staging` |
| Build path | `/` (raíz del repositorio) |
| Build Type | `Dockerfile` |
| Dockerfile Path | `Dockerfile` |
| Docker Context Path | `.` |
| Docker Build Stage | `runtime` (o vacío, usa la última etapa) |
| Container / Domain port | `3000` |
| Domain path | `/` |
| HTTPS | Activado |

Dejar vacíos los overrides de **Start Command / Entrypoint / Command** para respetar el arranque protegido de la imagen. Después de cambiar el tipo de build, Dockerfile o rama, hacer un **rebuild/redeploy**, no solo reiniciar el contenedor anterior.

Elegir un dominio exclusivo, por ejemplo `staging.tu-dominio.com`, y apuntar su DNS al servidor Dokploy. La web llama a `/api` en ese mismo dominio; no necesita otro dominio ni puerto público para la API.

En **Environment**, completar los campos de [staging.env.example](./staging.env.example). `CORS_ORIGIN` debe coincidir con el origen HTTPS exacto, sin barra final. Generar `JWT_SECRET` fuera de Git, por ejemplo con `openssl rand -hex 32`. No configurar secretos como variables `VITE_*` ni argumentos de build.

`VITE_API_URL=/api` y `VITE_APP_ENV=staging` se fijan en la compilación Docker. El arranque valida secreto, origen, host y base/usuario reales de PostgreSQL antes de preparar staging e iniciar la API.

## 3. Primer arranque automático

Configurar `STAGING_ADMIN_PIN` en Environment antes del primer deploy. Es obligatorio para crear el administrador y admite 4–12 dígitos. El identificador `STAGING_ADMIN_DOCUMENT` admite 5–15 dígitos; por defecto es `0000000000`. Usar un PIN exclusivo de pruebas, cambiarlo antes de exponer el entorno y no guardarlo en Git.

Al arrancar, la imagen ejecuta automáticamente:

```sh
node /app/deploy/staging.mjs bootstrap
```

- Si la base no tiene tablas, vistas ni secuencias de aplicación, crea el esquema declarativo actual mediante `prisma db push --skip-generate`, **sin** `--accept-data-loss`, `--force-reset` ni migraciones históricas.
- Si no hay plantas ni usuarios, crea una planta `STAGING` y un administrador activo con acceso total y autorización de operaciones; guarda el PIN con bcrypt.
- No crea clientes, tiendas, productos ni órdenes de ejemplo: los datos operativos empiezan en cero. Los catálogos se cargan desde la interfaz.
- Si ya existe una planta `STAGING` y sus usuarios, conserva datos, usuarios y credenciales, aunque las variables de administrador cambien.
- Rechaza una instalación existente con otra planta o una inicialización incompleta; no la resetea ni reemplaza información.
- Serializa la preparación mediante un bloqueo de PostgreSQL para evitar duplicados si varios contenedores arrancan juntos.

La API empieza a atender únicamente después de esta preparación. La imagen permite hasta 180 segundos de arranque inicial antes de aplicar el healthcheck. Una vez creado el administrador, retirar `STAGING_ADMIN_DOCUMENT` y `STAGING_ADMIN_PIN` y redesplegar: no se necesitan en posteriores arranques.

Es una inicialización limpia para pruebas, no una restauración de producción ni una reproducción de los triggers/SQL históricos fuera de Prisma. No se copian datos personales ni operativos de producción. Los comandos manuales `check`, `init-db` y `create-admin` siguen disponibles para diagnóstico/preparación de una base vacía, pero no son necesarios para el primer deploy normal.

**No ejecutar** `pnpm seed`, los scripts `seed-*`, `prisma migrate deploy`, `db push` directamente o comandos de restauración de producción. El seed histórico del repositorio elimina datos.

## 4. Actualizaciones

- Activar despliegue automático solo para `staging` cuando el primer despliegue esté verificado.
- Un push a `staging` no debe desplegar `main` ni la aplicación de producción.
- No volver a ejecutar `init-db` en una base inicializada. Revisar y aplicar por separado cambios de esquema aditivos sobre la base staging, con backup y el guard de configuración.
- El bootstrap no vuelve a ejecutar `db push` sobre una base inicializada, no actualiza el esquema automáticamente y nunca cambia el PIN de un usuario existente.
- Para reiniciar pruebas, crear otra base/servicio staging aislado y vacío; estos scripts no borran la base anterior.

## 5. Verificación

```sh
curl -f https://staging.tu-dominio.com/api/health
curl -f https://staging.tu-dominio.com/informes/desposte
```

Comprobar login, franja STAGING, permisos, recarga directa de rutas y descargas. `/api/no-existe` debe dar 404 JSON, no HTML. Confirmar backups y persistencia de datos después de redesplegar.

Para construir la imagen desde una máquina con Docker:

```sh
docker build -f Dockerfile --target runtime -t sigpro-staging .
docker run --rm --env-file staging-runtime.env -p 3100:3000 sigpro-staging
```

`staging-runtime.env` debe guardarse fuera del repositorio y contener únicamente la conexión staging y secretos nuevos.

Pruebas del guard y del alojamiento web, sin conexiones a una base real:

```sh
node --test deploy/staging.test.mjs
pnpm --filter @frigorifico/api exec jest --runInBand web-assets.spec.ts
```

El build web usa el comando Vite existente. El chequeo global TypeScript conserva errores anteriores en Canal Caliente y Peso en Pie; no se cambian esos módulos en esta preparación.

## Si falta index.html al arrancar

El error `WEB_DIST_PATH no contiene el build web (index.html)` indica que se usó una imagen sin la web o se cambió la ruta del build. Un log con **Node 20** corresponde al Dockerfile anterior de solo API; la imagen staging usa **Node 24**.

Confirmar rama `staging`, Dockerfile `Dockerfile`, contexto `.`, etapa `runtime`, puerto `3000` y ningún comando de arranque personalizado. Volver a construir la imagen. Las etapas de build y runtime comprueban que existen tanto `dist/main.js` como `dist/index.html`, para detectar una imagen incompleta durante la construcción.

Mantener `WEB_DIST_PATH=/app/apps/web/dist`. Si el servicio staging usa `postgres` u otros nombres, mantener su URL y configurar `STAGING_DATABASE_HOST` con su hostname interno exacto. No usar nunca un host de producción. Cambiar las variables de un PostgreSQL con volumen ya inicializado no crea otra base/usuario automáticamente.

Referencia: [Build Type de Dokploy](https://docs.dokploy.com/docs/core/applications/build-type).
