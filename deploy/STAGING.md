# SIGPRO staging en Dokploy

Una aplicación contiene la web compilada y la API bajo el mismo dominio. La API sigue en `/api`; las rutas React funcionan al entrar directamente o recargar. El escritorio y el agente local no se incluyen en la imagen. La web autenticada muestra una franja **STAGING**.

La rama `staging` parte de `main`. Los cambios locales del informe no forman parte de esta rama. El Dockerfile original de producción no se modifica.

## 1. Base de datos aislada

Crear en el proyecto staging de Dokploy un servicio **PostgreSQL 16**, con:

- Base: `planta_staging`.
- Usuario: `planta_staging`.
- Contraseña nueva y aleatoria, distinta de producción.
- Volumen persistente y backups propios. No publicar el puerto PostgreSQL a Internet.

Usar el hostname interno mostrado por Dokploy y asegurar que la aplicación y la base puedan comunicarse dentro del proyecto/red. El usuario staging no debe tener acceso a la base de producción. **No copiar la conexión `.env` local ni credenciales de producción.**

## 2. Aplicación web

Crear una **Application** nueva (no reutilizar la aplicación de producción):

| Campo Dokploy | Valor |
| --- | --- |
| Repository | `Oscarhernandez2006/PLANTA` |
| Branch | `staging` |
| Build path | `/` (raíz del repositorio) |
| Build Type | `Dockerfile` |
| Dockerfile Path | `Dockerfile.staging` |
| Docker Context Path | `.` |
| Docker Build Stage | `runtime` (o vacío, usa la última etapa) |
| Container / Domain port | `3000` |
| Domain path | `/` |
| HTTPS | Activado |

Elegir un dominio exclusivo, por ejemplo `staging.tu-dominio.com`, y apuntar su DNS al servidor Dokploy. La web llama a `/api` en ese mismo dominio; no necesita otro dominio ni puerto público para la API.

En **Environment**, completar los campos de [staging.env.example](./staging.env.example). `CORS_ORIGIN` debe coincidir con el origen HTTPS exacto, sin barra final. Generar `JWT_SECRET` fuera de Git, por ejemplo con `openssl rand -hex 32`. No configurar secretos como variables `VITE_*` ni argumentos de build.

`VITE_API_URL=/api` y `VITE_APP_ENV=staging` se fijan en la compilación Docker. El arranque valida secreto, origen y base/usuario reales de PostgreSQL antes de iniciar la API. Solo hace una consulta de identidad; no ejecuta migraciones, reinicios de esquema ni seeds.

Desplegar la aplicación. En una base vacía, la comprobación `/api/health` puede responder antes de crear el esquema: hacer el siguiente paso **antes de permitir pruebas funcionales**.

## 3. Primer arranque, solo en una base staging vacía

Desde la terminal del contenedor de la aplicación:

```sh
node /app/deploy/staging.mjs init-db
```

Comprueba base y usuario reales de PostgreSQL y rechaza cualquier base que ya contenga tablas, vistas o secuencias. Crea el esquema declarativo actual mediante `prisma db push --skip-generate`, **sin** `--accept-data-loss`, `--force-reset` ni migraciones históricas. Es una inicialización vacía para pruebas, no una restauración de producción ni una reproducción de los triggers/SQL históricos fuera de Prisma.

Agregar temporalmente `STAGING_ADMIN_DOCUMENT` (identificador numérico de pruebas de 5–15 dígitos) y `STAGING_ADMIN_PIN` (PIN nuevo de 4–12 dígitos) en Environment, guardar y volver a desplegar. Después:

```sh
node /app/deploy/staging.mjs create-admin
```

Solo crea una planta y su administrador de pruebas si no hay plantas ni usuarios. No borra ni reemplaza registros, y guarda el PIN con bcrypt. Retirar las dos variables de administrador y volver a desplegar. Ingresar con esas credenciales y cargar catálogos/datos de prueba desde la interfaz; no se copian datos personales ni operativos de producción.

**No ejecutar** `pnpm seed`, los scripts `seed-*`, `prisma migrate deploy`, `db push` directamente o comandos de restauración de producción. El seed histórico del repositorio elimina datos.

## 4. Actualizaciones

- Activar despliegue automático solo para `staging` cuando el primer despliegue esté verificado.
- Un push a `staging` no debe desplegar `main` ni la aplicación de producción.
- No volver a ejecutar `init-db` en una base inicializada. Revisar y aplicar por separado cambios de esquema aditivos sobre la base staging, con backup y el guard de configuración.
- Para reiniciar pruebas, crear otra base/servicio staging aislado y vacío; estos scripts no borran la base anterior.

## 5. Verificación

```sh
curl -f https://staging.tu-dominio.com/api/health
curl -f https://staging.tu-dominio.com/informes/desposte
```

Comprobar login, franja STAGING, permisos, recarga directa de rutas y descargas. `/api/no-existe` debe dar 404 JSON, no HTML. Confirmar backups y persistencia de datos después de redesplegar.

Para construir la imagen desde una máquina con Docker:

```sh
docker build -f Dockerfile.staging --target runtime -t sigpro-staging .
docker run --rm --env-file staging-runtime.env -p 3100:3000 sigpro-staging
```

`staging-runtime.env` debe guardarse fuera del repositorio y contener únicamente la conexión staging y secretos nuevos.

Pruebas del guard y del alojamiento web, sin conexiones a una base real:

```sh
node --test deploy/staging.test.mjs
pnpm --filter @frigorifico/api exec jest --runInBand web-assets.spec.ts
```

El build web usa el comando Vite existente. El chequeo global TypeScript conserva errores anteriores en Canal Caliente y Peso en Pie; no se cambian esos módulos en esta preparación.

Referencia: [Build Type de Dokploy](https://docs.dokploy.com/docs/core/applications/build-type).
