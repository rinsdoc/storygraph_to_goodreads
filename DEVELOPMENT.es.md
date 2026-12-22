# Desarrollo

[English](DEVELOPMENT.md) · **Español**

Cómo ejecutar, compilar y desplegar [StoryGraph → Goodreads](README.es.md) por tu cuenta.

## Ejecutarla en local

Requisitos: [Node.js](https://nodejs.org) 22.18+ (los tests ejecutan TypeScript directamente) y npm.

```sh
git clone https://github.com/rinsdoc/storygraph_to_goodreads.git
cd storygraph_to_goodreads
npm install
npm start
```

Después abre <http://localhost:4200>.

## Scripts

| Comando                  | Descripción                                                                       |
| ------------------------ | --------------------------------------------------------------------------------- |
| `npm start`              | Servidor de desarrollo con recarga en caliente en `localhost:4200`                |
| `npm run build`          | Build de producción en `dist/storygraph-converter/browser/`                       |
| `npm run watch`          | Build de desarrollo en modo watch                                                 |
| `npm test`               | Tests unitarios de la lógica de conversión (`tests/`), con el test runner de Node |
| `npm run test:coverage`  | Los mismos tests, con informe de cobertura de `src/`                              |
| `npm run typecheck:test` | Comprueba los tipos de los tests                                                  |
| `npm run format`         | Formatea todo el repo con Prettier                                                |
| `npm run format:check`   | Comprueba el formato sin cambiar ficheros                                         |

## Estructura del proyecto

```
src/
├── app/
│   ├── app.ts            # Componente raíz: estado del flujo, tema e idioma (signals)
│   ├── app.html          # Portada y flujo por pasos (solo claves de traducción)
│   ├── app.css           # Estilos del componente
│   ├── app.config.ts     # Providers de la aplicación (ngx-translate)
│   ├── app.config.server.ts  # Providers y páginas (/ y /es/) que se prerenderizan
│   ├── conversion.ts     # Lógica de conversión, comparación y división
│   ├── csv.ts            # Parser y serializador CSV (RFC 4180)
│   └── i18n/             # Traducciones (es.json, en.json)
├── styles.css            # Paleta (light-dark), fuentes y estilos globales
├── main.server.ts        # Punto de entrada del prerenderizado (solo en la build)
└── index.html            # Metadatos para buscadores y vistas previas de enlaces
public/                   # Iconos, imágenes de vista previa y sitemap
scripts/                  # Paso posterior a la build: incrusta el CSS global
docs/screenshots/         # Imágenes de estos README
.github/workflows/        # Despliegue en GitHub Pages
```

La lógica de conversión es TypeScript puro sin dependencias de Angular. Se portó de los scripts Python originales (`storygraph_to_goodreads.py`, `compare_csv.py`, `split.py`, `year_splitter.py`) y es fácil de testear o reutilizar.

## Traducciones

La interfaz usa [`@ngx-translate/core`](https://github.com/ngx-translate/core) con claves de traducción y el pipe `translate`. Las traducciones son archivos JSON en `src/app/i18n/` que se empaquetan en la build: sin http-loader ni peticiones en tiempo de ejecución. Cada idioma tiene su página: el inglés en la raíz y el español en `es/`, adonde un script de `index.html` lleva a quien lee en español. Para añadir un idioma:

1. Crea su JSON y regístralo en `TRANSLATIONS`, `languages`, `langFromUrl` y `updateMetadata` (`app.ts`).
2. Añade su ruta en `app.config.server.ts` y su página en `scripts/inline-css.mjs`.
3. Añade su enlace `hreflang` y su redirección en `index.html`, su URL en `public/sitemap.xml` y su imagen de vista previa, `public/og-image-<idioma>.png`.

## Despliegue

[`deploy.yml`](.github/workflows/deploy.yml) compila la app y la publica en GitHub Pages en cada push a `main`; también se puede lanzar a mano desde la pestaña _Actions_. La ruta base sale del nombre del repositorio, así que en un fork basta con activar Pages con _GitHub Actions_ como origen en _Settings → Pages_.

La build prerenderiza la portada en inglés (`index.html`) y en español (`es/index.html`), así que los buscadores y las vistas previas de enlaces reciben contenido real sin ejecutar JavaScript; después la app lo hidrata en el navegador. Sigue sin haber servidor. Tras la build, `scripts/inline-css.mjs` incrusta los estilos globales en las dos páginas, así que usa `npm run build` y no `ng build`. Las URL de `src/index.html` y `public/sitemap.xml` son absolutas: en un fork hay que cambiarlas por las propias.

Los buscadores solo leen el `robots.txt` de la raíz del dominio, así que el sitemap se anuncia en el del repositorio [`rinsdoc.github.io`](https://github.com/rinsdoc/rinsdoc.github.io).

## Tecnologías

- [Angular 21](https://angular.dev): componentes standalone, signals y el control de flujo integrado (`@if`, `@for`, `@switch`).
- [@ngx-translate/core](https://github.com/ngx-translate/core) para las traducciones.
- [Fontsource](https://fontsource.org) para incluir Young Serif y Kalam en la app.
- CSS moderno sin frameworks: `light-dark()`, `color-mix()`, máscaras, animaciones ligadas al scroll y consultas de contenedor `scroll-state`. Los navegadores sin estas novedades ven el mismo diseño sin esas animaciones.
