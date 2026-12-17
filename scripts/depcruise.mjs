import { registerHooks } from 'node:module'

// dependency-cruiser 18 skips TS and TSX with TypeScript 7.0. Keep its parser local to lint.
registerHooks({
  resolve(name, context, next) {
    if (name === 'typescript' || name === 'typescript/package.json')
      return next(name.replace('typescript', 'typescript-lint'), context)
    return next(name, context)
  },
})
