// Stub no-op de `server-only` para o ambiente de teste (vitest/jsdom).
//
// O pacote `server-only` resolve para um módulo que LANÇA fora do ambiente
// `react-server` (é assim que ele barra imports server→client no build). Os
// testes não rodam sob a condição `react-server`, então sem este alias todo
// módulo com `import 'server-only'` (usersStore, content/store, spec/*, etc.)
// quebraria já no import. Aqui ele vira um no-op; a proteção real continua
// valendo no build do Next (que usa o pacote de verdade). Aliasado em
// vitest.config.ts → resolve.alias['server-only'].
export {}
