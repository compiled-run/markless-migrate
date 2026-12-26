# atomic-crm-markless

Install the dependencies:

```sh
npm install
```

Start the dev server, then open http://localhost:3000:

```sh
npm run dev
```

Run the tests once, or keep them running as you edit:

```sh
npm run test
npm run test:watch
```

Format, lint and type-check everything, as CI would:

```sh
npm run check
```

Type-check every `.ts` and `.tsui` file:

```sh
npm run typecheck
```

Lint every `.ts` and `.tsui` file:

```sh
npm run lint
```

Build the app into `.output/`, then start the built server:

```sh
npm run build
node .output/server/index.mjs
```
