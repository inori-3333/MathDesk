import aliases from './bundledPaperAliases.json';

export const bundledPaperPath = path => aliases[path] || path;
